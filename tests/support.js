export {
  defaults,
  score,
  boxes,
  template,
  draw,
  settings,
} from '../supabase/functions/_shared/rules.js'
export const fresh = (text) => ({
  text,
  x: 0.1,
  y: 0.1,
  w: 0.8,
  h: 0.2,
  color: '#ffffff',
  stroke: '#000000',
  size: 0.065,
})
