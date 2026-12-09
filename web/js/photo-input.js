import { guard, toast } from './common.js'
export const photoAccept = 'image/*,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif'
export const photoHelp =
  '<details class="import-help"><summary>Import from Apple Photos</summary><p>Choose photos in the system picker if it offers Photos, or drag files here. In Photos on your Mac, select your pictures, choose File → Export → Export Photos, select JPEG and save to a Finder folder. Choose or drop those files here.</p></details>'
export function photoInput(input, area, receive) {
  input.accept = photoAccept
  const select = guard(async (files) => {
    if (!files.length) {
      toast('Drop image files here. For Apple Photos, export JPEGs to Finder first.')
      return
    }
    if (!input.multiple && files.length > 1) {
      toast('Choose one picture for this player.')
      return
    }
    await receive(files)
  })
  input.onchange = () => {
    const files = Array.from(input.files)
    input.value = ''
    if (files.length) select(files)
  }
  area.ondragover = (e) => {
    e.preventDefault()
    e.stopPropagation()
  }
  area.ondrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    const dt = e.dataTransfer
    const files = Array.from(dt.files)
    select(
      files.length
        ? files
        : Array.from(dt.items || [])
            .filter((i) => i.kind === 'file')
            .map((i) => i.getAsFile())
            .filter(Boolean),
    )
  }
}
