# mail.google.com

| tool | description |
|------|-------------|
| apply_sensitive_message_label | Adds TRASH or SPAM to one Gmail message; trash_message and mark_message_spam do the same and are preferred. |
| apply_sensitive_thread_label | Adds TRASH or SPAM to a whole Gmail conversation; trash_thread and mark_thread_spam do the same and are preferred. |
| create_draft | Creates a Gmail draft, optionally as a reply to a message, and returns its draft id; sends nothing. |
| create_filter | Creates a Gmail mail filter from criteria and label actions through Gmail's own filter form and returns its id. |
| create_label | Creates a Gmail user label, with missing parent labels of a nested name by default, and returns its id. |
| forward | Forwards one Gmail message with its attachments to the given recipients, with an optional comment. Sending is irreversible. |
| get_draft | Reads one Gmail draft by draft id at the requested level of detail, up to its raw source. |
| get_message | Reads one Gmail message by id at the requested level of detail, up to its raw RFC 822 source, without marking it read; refuses drafts. |
| get_thread | Reads one Gmail conversation by thread id with every non-draft message, at the requested level of detail, without marking it read. |
| label_message | Adds labels to one Gmail message and returns its labels afterwards; refuses TRASH and SPAM. |
| label_thread | Adds labels to every message of one Gmail conversation; refuses TRASH and SPAM. |
| list_drafts | Lists one page of Gmail drafts, optionally narrowed by a search query, with metadata or full text. |
| list_filters | Lists one page of Gmail's mail filters with their criteria and their actions as label ids to add and remove, flagging filters it can only partly describe. |
| list_labels | Lists every Gmail system and user label with its id, colour, visibility and thread counts. |
| mark_message_spam | Marks one Gmail message as Spam, as the Report spam button does. |
| mark_thread_spam | Marks a whole Gmail conversation as Spam, as the Report spam button does. |
| reply | Replies, or replies to all, to one Gmail message with Gmail's own quoting and threading. Sending is irreversible. |
| search_threads | Searches Gmail with Gmail's own search and returns one page of matching conversations with their recent messages' metadata; never returns drafts or bodies. |
| send_message | Sends a new Gmail message, a reply into a conversation, or an existing draft as it is. Sending is irreversible. |
| trash_message | Moves one Gmail message to Trash (soft delete). |
| trash_thread | Moves a whole Gmail conversation to Trash (soft delete). |
| unlabel_message | Removes labels from one Gmail message and returns its labels afterwards; refuses SPAM. |
| unlabel_thread | Removes labels from every message of one Gmail conversation; refuses SPAM. |
| unmark_message_spam | Unmarks one Gmail message as Spam without returning it to the Inbox. |
| unmark_thread_spam | Unmarks a whole Gmail conversation as Spam without returning it to the Inbox. |
| untrash_message | Takes one Gmail message out of Trash without returning it to the Inbox. |
| untrash_thread | Takes a whole Gmail conversation out of Trash without returning it to the Inbox. |
| update_draft | Changes a Gmail draft, keeping the fields not given but replacing its uploaded attachments; sends nothing. |
| update_label | Changes the name, colour or visibility of one Gmail user label, keeping every setting not given. |
| update_message_labels | Adds and removes labels on one Gmail message in a single change and returns its labels afterwards; refuses TRASH and SPAM. |
