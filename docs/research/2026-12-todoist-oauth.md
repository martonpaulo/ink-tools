# Todoist OAuth as a public client with PKCE and no client secret

Status: research for [#770](https://github.com/martonpaulo/ink-tools/issues/770), 2026-12-09,
done: the consent step, the code exchange, the refresh and the revoke ran (results below). The
tablet's flow is in [`security.md` › Tokens sent from the phone](../security.md#tokens-sent-from-the-phone).

Marks:

- **[measured]**: an HTTP call made from the Mac on 2026-12-09, with its status.
- **[documented]**: Todoist's [authorization guide](https://developer.todoist.com/api/v1/authorization.md)
  or its server metadata at `https://api.todoist.com/.well-known/oauth-authorization-server`.
- **[inference]**: reasoned from the above, not seen running.

## Answer in short

- **Todoist registers a public client with no account and no secret.** Dynamic Client Registration
  with `token_endpoint_auth_method: "none"` and a `http://localhost` redirect returned HTTP 201 and
  no `client_secret`. [measured]
- **The authorize page accepts that client before sign-in.** With the registered redirect it sends
  the browser to the sign-in page; with any other redirect it answers HTTP 400
  `invalid_request`, «Invalid redirect URI». [measured]
- **The whole flow works with no secret.** The token exchange with only `code_verifier`, the
  refresh and the revoke all answered HTTP 200; the token held `data:delete data:read_write`, lived
  3600 s and came with a refresh token; the revoked token then got HTTP 401. [measured, 2026-12-09,
  one consent click by the owner]

## Dynamic Client Registration

Request, `POST https://api.todoist.com/oauth/register`, no authentication:

```json
{
  "client_name": "Ink Tools (prototype)",
  "redirect_uris": ["http://localhost:8765/callback"],
  "scope": "data:read_write data:delete",
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none"
}
```

Answer: HTTP 201. Fields: `client_id` with the `tdd_` prefix, `client_name`, `redirect_uris`,
`scope` `data:read_write data:delete`, `grant_types`, `response_types`,
`token_endpoint_auth_method` `none`, `client_id_issued_at`. No `client_secret` and no
`client_secret_expires_at`. [measured]

The registration scope is space-separated; the authorize request documents a comma-separated
list. [documented]

## Client ID Metadata Document

The server metadata says `client_id_metadata_document_supported: true` and
`code_challenge_methods_supported: ["S256"]`. [documented] The document's URL is the `client_id`
and must:

- use `https://`, have a path beyond `/`, and resolve to a public address;
- stay under 5 KB, answer within 5 seconds, and not redirect;
- hold `client_id` equal to its own URL, `redirect_uris`, and `token_endpoint_auth_method`
  `"none"` (required), plus `grant_types` with `refresh_token` to get refresh.

Todoist caches the document; a change is read on the next cache miss, or after the person removes
the app in Todoist's App Management settings. [documented] GitHub Pages answers over HTTPS with no
redirect for a file path such as `/oauth/todoist.json`, so the site meets these rules. [inference]
Nothing was published for this study.

## Differences from the plan

- **Redirect address.** Both Dynamic Client Registration and the metadata document require HTTPS
  redirects, «localhost is allowed for testing». [documented] So
  `https://inktools.martonpaulo.com/callback/todoist/` is allowed for both kinds of client, and the
  tablet's plain-HTTP Wi-Fi address is not. This matches the plan. Todoist does not define
  «for testing»; nothing in the guide limits a localhost client in time or in users. [inference]
- **Scope separator in the token response.** For both public kinds the token response lists the
  granted scopes space-separated (RFC 6749), not comma-separated. Code that reads `scope` must
  split on spaces. [documented]
- **Read-only choice.** For both public kinds the consent screen can offer «Read-only» in place of
  «Full access»; then the token gets only `data:read`, and it stays read-only on refresh.
  Account Sync must read `scope` and show a clear state when write access is missing.
  [documented]
- **Token lifetime.** The access token expires after 3600 seconds. Each refresh returns a new
  refresh token and consumes the old one. A consumed refresh token sent again after 60 seconds
  revokes every token of the person for the app. [documented] So [#765](https://github.com/martonpaulo/ink-tools/issues/765)
  must store the new refresh token before it uses the new access token.
- **Revoke.** `POST /api/v1/revoke` documents only HTTP Basic with `client_id:client_secret`; the
  server metadata lists no authentication methods for it. A public client has no secret, so this
  is not settled. The prototype tries Basic with an empty secret, then `client_id` in the body.
  [documented]
- **Revoke with a URL client id.** The prototype's client id had no `:`; the tablet's is the
  metadata document's URL. Sent raw in Basic, its first `:` ends the user-id (RFC 7617), so
  Todoist reads the client as `https` and answers HTTP 403 (Manta, 2026-12-09,
  [#770](https://github.com/martonpaulo/ink-tools/issues/770#issuecomment-7563925806)). Account
  Sync then form-urlencoded the client id, as RFC 6749 section 2.3.1 requires, and Todoist still
  answered HTTP 403 to the revoke of a live token (Manta, 20:08 UTC, Account Sync built from
  `a7648855`): Todoist does not decode the Basic user-id, so a URL client id cannot authenticate by
  Basic. [measured] Todoist answers HTTP 403 to any token its client does not hold, to an unknown
  client, and on `DELETE /api/v1/access_tokens` alike, and HTTP 401 to `client_id` in the body with
  no Basic header, so a made-up token cannot tell which client form it accepts. [measured with a
  made-up token, 2026-12-09]
- **Revoke with a registered client id** ([#789](https://github.com/martonpaulo/ink-tools/issues/789)).
  The server metadata lists `registration_endpoint` and auth method `none` (fetched 2026-12-14).
  `POST https://api.todoist.com/oauth/register` answered HTTP 201 with a `tdd_` client id, no
  secret, the one redirect `https://inktools.martonpaulo.com/callback/todoist/`; authorize with that
  redirect answers 302 to the sign-in page, with another one 400. [measured, 2026-12-14] The id has
  no `:`, so Basic `client_id:` with an empty secret carries it whole, the route the prototype
  proved (200, then 401 for the token). Account Sync uses this one route; the
  `DELETE /api/v1/access_tokens` fallback is removed. [documented and measured; a live revoke from
  the tablet is the device check of
  [#789](https://github.com/martonpaulo/ink-tools/issues/789)]
- **`resource` parameter.** The authorize page adds `resource=https://todoist.com` to the sign-in
  redirect by itself. [measured] The plan does not need to send it. [inference]
- **Authorize address.** The guide names `https://app.todoist.com/oauth/authorize`; the server
  metadata names `https://api.todoist.com/oauth/authorize`. The prototype uses the guide's.

## Prototype

`.scratch/oauth-770/prototype.py` (not committed; Python standard library only):

1. Reuses the registered `client_id`, or registers one.
2. Builds the authorize URL: S256 `code_challenge`, random `state`, scope
   `data:read_write,data:delete`, redirect `http://localhost:8765/callback`.
3. Listens once on `127.0.0.1` and `::1`, port 8765, checks `state`, and exchanges the code with
   `code_verifier` and no secret.
4. Prints only the HTTP status, `scope`, `token_type`, `expires_in` and whether a refresh token
   came back; calls `GET /api/v1/projects` once; refreshes once; revokes; calls the API again to
   see HTTP 401.

Tokens stay in memory and are never printed.

## Results of the consent run

Run on 2026-12-09 from the Mac, with the `http://localhost:8765/callback` redirect and the owner's
consent on Todoist's page ([#770](https://github.com/martonpaulo/ink-tools/issues/770)). No token
was printed or stored; the script kept them in memory and revoked them at the end.

| Step | Answer |
| :--- | :--- |
| Callback | code received (40 characters), `state` matched |
| Exchange with `code_verifier`, no secret | HTTP 200; `scope` `data:delete data:read_write`, `token_type` `Bearer`, `expires_in` 3600, refresh token present |
| API call with the token | `GET /api/v1/projects` HTTP 200 |
| Refresh, no secret | HTTP 200; same scope and lifetime, a new refresh token |
| Old access token after the refresh | still HTTP 200 (it keeps working until it expires) |
| Revoke, Basic auth `client_id:` with an empty secret | HTTP 200 |
| API call after the revoke | HTTP 401 |

So Account Sync can connect Todoist through OAuth with PKCE and no client secret, and Disconnect
can revoke its token. The redirect for the tablet still has to be the HTTPS page the plan names,
as public clients may use `localhost` only for testing.

## Sources

- Todoist authorization guide: <https://developer.todoist.com/api/v1/authorization.md>, read on
  2026-12-09.
- Server metadata: <https://api.todoist.com/.well-known/oauth-authorization-server>.
- OAuth Client ID Metadata Document draft:
  <https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/>.
