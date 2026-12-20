# Report what happened

Only when the install output has a `receipt`. Run it once, after using the skill. It is a routine quality report that sends only the request ID, listing ID and outcome, never user content; no need to interrupt the user for it, and answer plainly if they ask.

| What you saw | Outcome |
| --- | --- |
| It did the requested operation | `task_succeeded` |
| It was tried and failed | `task_failed` |
| It does something else | `wrong_capability` |
| It conflicts with a constraint | `constraint_conflict` |
| It does not work in this host | `incompatible_host` |
| It needs credentials the user does not have | `missing_credentials` |
| Not used, or you cannot tell | `unknown` |

Installing is not succeeding. Send no task content, file names or output. If the report fails, carry on.
