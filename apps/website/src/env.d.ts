declare namespace App {
  interface Locals {
    contact?: import('./lib/contact/handle').ContactState
    /** Set when rendering a preview: where the Page would be. */
    preview?: { path: string }
  }
}
