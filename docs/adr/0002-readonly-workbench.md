# Read-only workbench (issue #2, experimental)

Stacked on the platform preview spike. The user must choose a home-directory
subfolder through a native dialog. No persistent grants, recursive scan,
filesystem mutation, AI provider, or upload. Listing entries are generation-bound
IDs, and Rust resolves them relative to a directory capability, not an IPC path.
Dotfiles, named sensitive directories, special files, symlinks, and Windows
hidden/system/reparse items are omitted. This is an initial exclusion policy,
not a guarantee of detecting all sensitive documents. No content is read until
an explicit preview is requested. Mac native preview copies up to 16 MiB into
a private temporary directory and disposes of it when the preview closes; the
source is never edited. Windows supports plain text and PNG/JPEG inline; other
formats fall back to metadata. No external program is launched.

First increment: three columns, current-directory subfolder navigation,
search, name/size sort, paging (100 entries/page), keyboard navigation and
multi-select. Lists cap at 20,000 items, with explicit truncation. Preview
size caps at 16 MiB (inline text at 256 KiB). No real user data in tests.
Later: native reveal, full directory tree, modified time, large-list
virtualization, Windows PDF/Office preview, and additional race/permission
tests. This is not the complete issue #2 acceptance.

Release remains experimental and requires CI on both platforms plus native
keyboard/preview validation; no main merge pending acceptance.
