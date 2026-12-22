# Draft: question to Ratta about unofficial clients

Status: draft of 2026-12-22 for [#967](https://github.com/martonpaulo/ink-tools/issues/967). Not sent. The owner sends it.

**Subject:** May a personal tool use Supernote Cloud with its owner's own account?

Hello,

I make Ink Tools, free and open-source tools for Supernote: https://github.com/martonpaulo/ink-tools

I am planning a browser extension that lets a person read and edit their own notes on a computer. The person would
sign in with their own Supernote account. The extension would list their notes, download one, and save it back. It
would not touch other accounts, and the password would go only to your servers and never be stored.

Your user agreement does not mention tools like this, so I would like to ask before I publish anything:

1. Do you allow an unofficial app or browser extension to use Supernote Cloud with the person's own account?
2. Your servers refuse requests that carry a browser extension's `Origin` header. May the extension leave that header
   out, or do you prefer another way?
3. Is there an official API, or a plan for one, that I should use instead?
4. Are there limits I should respect, such as the number of requests?

If the answer is no, I will not publish the cloud part.

Thank you.
