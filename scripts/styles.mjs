import {readFileSync} from 'node:fs'

// These small local stylesheets are needed for the first screen. Preserve
// their order and relative resource URLs, even under a Pages subdirectory.
export function inlineStyles(html) {
  return html.replace(/<link rel="stylesheet" href="\.\/([\w-]+\.css)">/g, (_,name) => {
    const css = readFileSync('public/'+name,'utf8').replace(/\r\n/g,'\n')
      .replace(/url\(\/(?!\/)/g,'url(./').trim()
    if (/<\/style/i.test(css)) throw new Error('Cannot inline '+name)
    return '<style>\n'+css+'\n</style>'
  })
}
