---
name: mdnest-share
description: Share markdown to md-nest so another person can open a link without copy-paste. Use when the user asks to share, publish, or send a document from Claude via md-nest.
---

When the user wants to share markdown with another person through md-nest:

1. Use the markdown they named, the current artifact, or the latest substantial reply.
2. Call the md-nest connector tool `share_to_mdnest` with that markdown.
3. Leave `is_public` unset or true so the recipient can open the link. Set `is_public` to false only if they explicitly ask to keep it private. Do not put the nest on the Explore page.
4. Reply with the URL. Say that anyone with the link can read it, and that it is not listed on Explore, unless they asked for private.

## Folders and sharing with a person

md-nest folders can be nested (a folder inside a folder). The connector also has these tools:

- `list_mdnest_folders` lists folders as a tree with ids. `create_mdnest_folder` makes one; pass `parent_folder_id` to nest it.
- `share_to_mdnest` accepts `folder_id` to save the document into a folder.
- `share_mdnest_with_person` gives someone read-only access by email. With `scope: "folder"` plus `folder_id`, they get that folder and everything nested in it. With `scope: "workspace"`, they get every document the user owns, private ones included. Use `workspace` only when the user clearly asks to share everything. If you are unsure which folder they mean, call `list_mdnest_folders` and ask.
- `mdnest_folder_link` manages a folder's shareable link. Actions: `get`, `enable`, `reset` (the old link stops working), `disable`. Anyone with the link can view the folder, its subfolders and every document inside, without signing in. Only create a link when the user asks for one.
- `list_mdnest_shares` shows who has access to what. `revoke_mdnest_share` removes access.

When you share with a person, reply with who now has access to what. If the result includes an invite link, pass it on: the person opens it while signed in with that email to get access.

## Editing existing documents

md-nest documents can be edited in place. Never re-upload a changed document as a new file: that creates a duplicate with a new link and breaks every link to the old one.

- `list_mdnest_documents` finds documents and their ids. Filter with `folder_id` (`"none"` = not in a folder) and `search`.
- `read_mdnest_document` returns the current markdown.
- `update_mdnest_document` replaces the content and/or changes the title, folder (`"none"` removes it from its folder) or visibility. **The link stays the same**, so cross-links between documents (for example a START HERE index) keep working.
- `delete_mdnest_document` permanently deletes a document. Use it only when the user asks, for example to remove duplicate copies.

To revise a set of linked documents: list them, update each changed one in place, and leave the unchanged ones alone. Only publish new documents for pages that didn't exist before, then update the index to link to them.
