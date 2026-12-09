const colors = /^#[a-f0-9]{6}$/i
export function layoutRecord(row) {
  if (
    !row ||
    typeof row.id !== 'string' ||
    !/^[\w-]{1,100}$/.test(row.id) ||
    !Array.isArray(row.boxes) ||
    row.boxes.length > 100
  )
    throw Error('Invalid saved layout')
  const bounded = (v, min, max) => {
    if (!Number.isFinite(v) || v < min - 0.00001 || v > max + 0.00001)
      throw Error('Invalid layout coordinates')
    return Math.min(max, Math.max(min, v))
  }
  const boxes = row.boxes.map((b) => {
    const w = bounded(b.w, 0.025, 1),
      h = bounded(b.h, 0.018, 1)
    if (
      !colors.test(b.color) ||
      !colors.test(b.stroke) ||
      !['Impact', 'Georgia', 'Arial', 'Courier New'].includes(b.font) ||
      !['left', 'center', 'right'].includes(b.align)
    )
      throw Error('Invalid caption style')
    return {
      x: bounded(b.x, 0, 1 - w),
      y: bounded(b.y, 0, 1 - h),
      w,
      h,
      rotation: bounded(b.rotation, -180, 180),
      size: bounded(b.size, 0.009, 0.35),
      outline: bounded(b.outline, 0, 0.025),
      color: b.color,
      stroke: b.stroke,
      font: b.font,
      align: b.align,
      upper: b.upper === true,
      text: '',
    }
  })
  return { id: row.id, boxes }
}
