/*
 * The sign-in script of this site (#770): it forwards a sign-in's answer from the service to the tablet.
 *
 * The service redirects the phone to `/callback/<service>/` with `code` (or `error`) and `state`.
 * Device Link wrote the state as `<IPv4>.<port>.<secret>`: the tablet's listener on the Wi-Fi and the
 * 32 hex digits of its one-time page. This script opens `http://<IPv4>:<port>/callback/<service>` with
 * the same fields (Workbench's url-standard.md, workbench#2547), by a top-level
 * navigation, only when the address is a private IPv4 address and the secret is 32 hex digits, so it
 * never sends the answer anywhere else; the tablet takes it only when the secret is its own.
 * The navigation keeps this page in the history, so Back from a tablet the phone cannot reach shows
 * the help again, and a page reached by Back does not forward a second time.
 * It stores nothing, sends no request of its own and loads nothing.
 */
(function () {
  'use strict';

  var STATE = /^((?:\d{1,3}\.){3}\d{1,3})\.(\d{1,5})\.([0-9a-f]{32})$/;
  /** This page's own path names the service: `/callback/todoist/`. */
  var CALLBACK = /^\/callback\/([a-z]+)\/?$/;
  /** RFC 1918's private ranges, where a tablet on home Wi-Fi sits. */
  var PRIVATE = /^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/;

  /**
   * The tablet page's origin, or null. The browser's URL parser refuses an octet past 255 and a port
   * past 65535, and the origin must read back as written, so no number is read two ways.
   */
  function tabletOrigin(address, port) {
    if (!PRIVATE.test(address) || Number(port) < 1) {
      return null;
    }
    try {
      var url = new URL('http://' + address + ':' + port + '/');
      return url.hostname === address && url.port === port ? url.origin : null;
    } catch (invalid) {
      return null;
    }
  }

  /** The tablet's page with the answer's fields, or null when the answer does not name one. */
  function target(search, pathname) {
    var service = CALLBACK.exec(pathname);
    if (!service) {
      return null;
    }
    var query = new URLSearchParams(search);
    var state = query.get('state') || '';
    var match = STATE.exec(state);
    var origin = match && tabletOrigin(match[1], match[2]);
    if (!origin) {
      return null;
    }
    var forwarded = new URLSearchParams();
    ['code', 'error'].forEach(function (name) {
      var value = query.get(name);
      if (value !== null) {
        forwarded.set(name, value);
      }
    });
    if (!forwarded.has('code') && !forwarded.has('error')) {
      return null;
    }
    forwarded.set('state', state);
    return origin + '/callback/' + service[1] + '?' + forwarded.toString();
  }

  var status = document.getElementById('status');
  var open = document.getElementById('open');
  // The row, not the link, is hidden: the site's button style would show a hidden link.
  var row = document.getElementById('open-row');
  var link = target(window.location.search, window.location.pathname);
  if (!link) {
    status.textContent = status.getAttribute('data-unknown');
    return;
  }
  open.setAttribute('href', link);
  row.hidden = false;
  var entries = window.performance && window.performance.getEntriesByType ? window.performance.getEntriesByType('navigation') : [];
  if (entries.length && entries[0].type === 'back_forward') {
    status.textContent = status.getAttribute('data-back');
    return;
  }
  status.textContent = status.getAttribute('data-opening');
  // Only once the page has loaded: a navigation stops the loads still running, and the phone then
  // showed the logo as a broken image while the tablet answered (#770).
  var go = function () {
    window.location.assign(link);
  };
  if (document.readyState === 'complete') {
    go();
  } else {
    window.addEventListener('load', go);
  }
})();
