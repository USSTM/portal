import { createFileRoute, useRouter } from '@tanstack/react-router'
import { getPortalShell } from '#/auth/shell'
import { AccessDenied, SignIn } from '../components/auth-state'
import { useRef, useState, useEffect, useMemo, type InputHTMLAttributes, type ReactNode } from 'react'

import {
    ChevronLeft,
    ChevronRight,
    RefreshCw
} from 'lucide-react'

import {
    type Column,
    type ColumnDef,
    type ColumnMeta,
    type RowData,
    type ColumnFiltersState,
    getCoreRowModel,
    getSortedRowModel, 
    getFilteredRowModel,
    getPaginationRowModel,
    flexRender, 
    useReactTable } from '@tanstack/react-table'

import { type Order, insertOrdersInTable, getOrdersFromTable, confirmOrder } from '../features/pickup/manage-orders.ts'

import { Suspense } from 'react'

import { useQuery } from '@tanstack/react-query'

declare module '@tanstack/react-table' {
    interface ColumnMeta<TData extends RowData, TValue> {
        filterVariant?: 'text' | 'range' | 'select'
    }
}

export const Route = createFileRoute('/pickup')({
  component: Pickup,
  loader: async () => {
    return {
        details: await getOrdersFromTable(),
        shell: await getPortalShell()
    }
  }
})

/*
const Filter = ({column} : { column: Column<any,unknown> }) => {
    const columnFilterValue = column.getFilterValue()
    const { filterVariant } = column.columnDef.meta ?? {}

    return (
        <div>
            <div>
                <DebouncedInput
                    type="number"
                    value={
                        (columnFilterValue as [number, number])?.[0] ?? ''
                    }
                    onChange={(value) => {
                        column.setFilterValue((old: [number, number]) => [value, old?.[1]])
                    }}
                    placeholder={'Min'}
                />
                <DebouncedInput
                    type="number"
                    value={
                        (columnFilterValue as [number, number])?.[1] ?? ''
                    }
                    onChange={(value) => {
                        column.setFilterValue((old: [number, number]) => [old?.[0],  value])
                    }}
                    placeholder={'Max'}
                />
            </div>
        </div>
    )
}
*/

const DebouncedInput = ({value: initialValue, onChange, debounce=500, ...props}
    : {
        value: string
        onChange: (value: string) => void
        debounce?: number
    } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'>
) => {
    const [value, setValue] = useState(initialValue)
    useEffect(() => {
        setValue(initialValue)
    }, [initialValue])

    useEffect(() => {
        const timeout = setTimeout(() => {
            onChange(value)
        }, debounce)

        return () => clearTimeout(timeout)
    }, [value])

    return (
        <input 
            {...props}
            value={value}
            onChange={(e) => setValue(e.target.value)}
        />
    )

}

const Dialog = ({isOpen, onClose, onSubmit, title, value, children}: {
    isOpen: boolean
    onClose: () => void
    onSubmit: () => void
    title: string
    value: string
    children: ReactNode
}) => {

    const dialogRef = useRef<HTMLDialogElement>(null)

    const [text, setText] = useState<string>('')
    const [error, setError] = useState<boolean>(false)

    useEffect(() => {
        const dialog = dialogRef.current

        if (!dialog){
            return 
        }
        if (isOpen) {
            console.log("Dialog set")
            dialog.showModal()
        }
        else {
            console.log("Dialog close")
            dialog.close()
        }

    }, [isOpen])

    return (
        <dialog ref={dialogRef} className="backdrop:bg-black/50 bg-white p-6 rounded-lg max-w-sm m-auto w-full">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-light">{title}</h3>
            </div>
            {children}
            <div className="flex justify-center items-center flex-col gap-2">
                {error && <h3 className="p-2 text-red-500">ERROR: Invalid value entered. Please enter the correct Order ID.</h3>}
                <input type="text" className="p-2 m-1 border-2 rounded-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="Enter the Order ID" />
                <div className="flex justify-center items-center gap-2">
                    <button type="button" className="p-2 text-white hover:bg-sky-700 bg-sky-600 rounded-sm" onClick={() => {
                        if (text === value){
                            onSubmit()
                        }
                        else {
                            setError(true)
                        }
                    }}>Submit</button>
                    <button type="button" className="p-2 text-white hover:bg-red-700 bg-red-600 rounded-sm" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </dialog>
    )

}

function Pickup() {
    
    const {details, shell} = Route.useLoaderData()
    
    const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
    const [checked, setChecked] = useState<boolean>(false)

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    })

    const [compPagination, setCompPagination] = useState({
        pageIndex: 0,
        pageSize: 10
    })

    const data : Order[] = useMemo(() => details.map((order) => {
        const orderElement : Order = {
            orderId: order.orderId,
            orderNumber: order.orderNumber,
            studentName: order.customerName,
            email: order.customerEmail ?? '',
            itemId: order.itemId ?? '',
            item: order.item,
            quantity: order.quantity ?? 0,
            createdAt: String(order.createdAt),
            isPickedUp: order.status ?? false,
            pickupAt: order.pickupAt ?? undefined,
            pickupTime: order.pickupTime
        }
        return orderElement
    }), [details])

    const SyncOrders = () => {
        const router = useRouter()

        return (
            <button onClick={async () => { 
                await insertOrdersInTable()
                router.invalidate()
                }
            } className="cursor-pointer">
                <RefreshCw />
            </button>
        )
    }

    const PickupCell = ({ order } : {order: Order}) => {
        const [isOpen, setIsOpen] = useState<boolean>(false)    
        const [error, setError] = useState<boolean>(false)
        
        const router = useRouter()  
        
        return (
                <div>
                    <input type="checkbox" checked={order.isPickedUp} onChange={() => setIsOpen(true)}></input>
                    <Dialog 
                        isOpen={isOpen} 
                        onClose={() => setIsOpen(false)}
                        onSubmit={async () => {
                            await confirmOrder({
                                data: {
                                    id: order.orderId
                                }
                            })
                            setIsOpen(false)
                            router.invalidate()
                        }}
                        title="Confirm Order Pickup" 
                        value={order.orderNumber}
                    >
                        <h4>
                            Enter the Order ID provided by Square for the user's order to confirm order pickup.
                        </h4>
                    </Dialog>
                </div>
        )
    }

    const progressColumns = useMemo<ColumnDef<Order, unknown>[]>(() => [
        {accessorKey: 'orderNumber', header: 'Order Number', meta: {}},
        {accessorKey: 'studentName', header: 'Student Name', meta: {}},
        {accessorKey: 'email', header: 'Email', meta: {}},
        {accessorKey: 'item', header: 'Item', meta: {filterVariant: 'select'}},
        {accessorKey: 'quantity', header: 'Quantity', meta: {filterVariant: 'range'}},
        {accessorKey: 'createdAt', header: 'Created At', meta: {filterVariant: 'range'}},
        {accessorKey: 'isPickedUp', 
            header: 'Confirm Order Pickup', 
            meta: {},
            cell: ({row}) => <PickupCell order={row.original} />
        },
    ], [])

    const completedColumns = useMemo<ColumnDef<Order, unknown>[]>(() => [
        {accessorKey: 'orderNumber', header: 'Order Number', meta: {}},
        {accessorKey: 'studentName', header: 'Student Name', meta: {}},
        {accessorKey: 'email', header: 'Email', meta: {}},
        {accessorKey: 'item', header: 'Item', meta: {filterVariant: 'select'}},
        {accessorKey: 'quantity', header: 'Quantity', meta: {filterVariant: 'range'}},
        {accessorKey: 'pickupTime', header: 'Pickup Time', meta: {filterVariant: 'range'}},
    ], [])

    const pendingData = useMemo(() => data.filter(detail => !detail.isPickedUp), [data])
    const completedData = useMemo(() => data.filter(detail => detail.isPickedUp), [data])

    const inProgress = useReactTable({
        data: pendingData,
        columns: progressColumns,
        state: {
            columnFilters,
            pagination,
        },
        getPaginationRowModel: getPaginationRowModel(),
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        onColumnFiltersChange: setColumnFilters,
        onPaginationChange: setPagination,
        autoResetPageIndex: false,
    })

    const completed = useReactTable({
        data: completedData,
        columns: completedColumns,
        state: {
            columnFilters,
            pagination: compPagination,
        },
        getPaginationRowModel: getPaginationRowModel(),
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        onColumnFiltersChange: setColumnFilters,
        onPaginationChange: setCompPagination,
        autoResetPageIndex: false,
    })

    if (shell.kind == 'anonymous') return <SignIn />
    if (shell.kind == 'denied') return <AccessDenied />

    if (shell.kind == 'member' || shell.kind == 'superuser') {
        return (
            <div className="max-w-4xl flex flex-col gap-8">
                
                {/* Page Header */}
                <header className="flex flex-col gap-2">
                    <h1 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">
                        Pickup
                    </h1>
                </header>

                <main className="flex flex-col gap-2">
                    <span className="flex justify-between">
                        <h2 className="text-xl font-semibold text-foreground tracking-tight">
                            Orders Pending Pickup
                        </h2>
                        <SyncOrders />
                    </span>
                    <Suspense fallback={<p>Loading data...</p>}>
                        <table>
                            <thead>
                                <Suspense fallback={<p>Loading data...</p>}>
                                    {
                                        inProgress.getHeaderGroups().map((headerGroup) => (
                                            <tr key={headerGroup.id}>
                                                {headerGroup.headers.map(header => (
                                                    <th key={header.id}>
                                                        {flexRender(header.column.columnDef.header, header.getContext())}
                                                    </th>
                                                ))}
                                            </tr>
                                        ))
                                    }
                                </Suspense>
                            </thead>
                            <tbody>
                                <Suspense fallback={<p>Loading data...</p>}>
                                    {inProgress.getRowModel().rows.map(row => (
                                        <tr key={row.id}>
                                            {row.getVisibleCells().map(cell => (
                                                <td key={cell.id} className="text-center vertical-middle">
                                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </Suspense>
                            </tbody>
                        </table>
                        <div className="flex gap-2 justify-center">
                            <button onClick={() => inProgress.previousPage()} disabled={!inProgress.getCanPreviousPage()}>
                                {
                                    inProgress.getCanPreviousPage()
                                    &&
                                    <ChevronLeft />
                                }
                            </button>
                            <h4>{inProgress.getState().pagination.pageIndex + 1} of {inProgress.getPageCount()}</h4>
                            <button onClick={() => inProgress.nextPage()} disabled={!inProgress.getCanNextPage()}>
                                {
                                    inProgress.getCanNextPage()
                                    &&
                                    <ChevronRight />
                                }
                            </button>
                        </div>
                    </Suspense>
                    <h2 className="text-xl font-semibold text-foreground tracking-tight">
                        Completed Orders
                    </h2>
                    <Suspense fallback={<p>Loading data...</p>}>
                        <table>
                            <thead>
                                <Suspense fallback={<p>Loading data...</p>}>
                                    {
                                        completed.getHeaderGroups().map((headerGroup) => (
                                            <tr key={headerGroup.id}>
                                                {headerGroup.headers.map(header => (
                                                    <th key={header.id}>
                                                        {flexRender(header.column.columnDef.header, header.getContext())}
                                                    </th>
                                                ))}
                                            </tr>
                                        ))
                                    }
                                </Suspense>
                            </thead>
                            <tbody>
                                <Suspense fallback={<p>Loading data...</p>}>
                                    {completed.getRowModel().rows.map(row => (
                                        <tr key={row.id}>
                                            {row.getVisibleCells().map(cell => (
                                                <td key={cell.id} className="text-center vertical-middle">
                                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </Suspense>
                            </tbody>
                        </table>
                        <div className="flex gap-2 justify-center">
                            <button onClick={() => completed.previousPage()} disabled={!completed.getCanPreviousPage()}>
                                {
                                    completed.getCanPreviousPage()
                                    &&
                                    <ChevronLeft />
                                }
                            </button>
                            <h4>{completed.getState().pagination.pageIndex + 1} of {completed.getPageCount()}</h4>
                            <button onClick={() => completed.nextPage()} disabled={!completed.getCanNextPage()}>
                                {
                                    completed.getCanNextPage()
                                    &&
                                    <ChevronRight />
                                }
                            </button>
                        </div>
                    </Suspense>
                </main>
            </div>
        )
    }
}