// The page's shortest helpers, for each file that draws a part of it.

export const $ = (id) => document.getElementById(id)

/** A new element of `tag` with `properties` set on it and `children` in it. */
export function element(tag, properties = {}, ...children) {
  const made = Object.assign(document.createElement(tag), properties)
  made.append(...children)
  return made
}

/** Whether this computer is a Mac, whose keys have other names. */
export const isMac = /Mac/.test(navigator.platform)
