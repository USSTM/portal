# Let Clubs unpublish Events

This revises [ADR-0005](0005-expose-events-through-a-public-api.md), which gave Events no draft state. Clubs need to hold a date before an Event is ready to announce, so each Event now has a published state. It defaults to published, existing Events were migrated as published, and anyone who can edit an Event can publish or unpublish it. The public Events API omits unpublished Events and its response shape is unchanged.

Every signed-in Member and the Superuser sees every Club's Events in the Portal, with unpublished ones labelled "Unpublished", so Clubs can spot date conflicts. This widens the visibility in [ADR-0004](0004-give-event-control-to-one-owning-club.md), including to Members without Club Access. It grants no authority to edit or delete them.
