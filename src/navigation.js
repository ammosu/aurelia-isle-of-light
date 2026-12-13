import { MathUtils } from 'three'

// The suggested circuit ends with a long glide from North Pass across the bay.
// The route is advice only. Walking into any shard still collects it.
export function createNavigation(shards, position, view) {
  const route = [0, 6, 5, 4, 3, 2, 1].map((i) => shards[i])
  let selected = null
  let next = 0

  function reset() {
    next = 0
    selected = null
  }
  function pin(shard) {
    selected = shard && !shard.found && route.includes(shard) ? shard : null
  }
  function cycle(step) {
    const available = route.filter((s) => !s.found)
    const index = available.indexOf(target())
    if (available.length) pin(available[(index + step + available.length) % available.length])
  }
  function collect(shard) {
    if (selected === shard) selected = null
    next = (route.indexOf(shard) + 1) % route.length
  }
  function target() {
    if (selected && !selected.found) return selected
    for (let i = 0; i < route.length; i++) {
      const s = route[(i + next) % route.length]
      if (!s.found) return s
    }
    return null
  }
  function face() {
    const goal = target()
    if (!goal) return false
    const heading = () => Math.atan2(goal.x - position.x, position.z - goal.z)
    const distance = Math.hypot(position.x - goal.x, position.z - goal.z)
    const slope = Math.atan2(position.y - goal.y, distance + 6)
    view.look.center(heading(), MathUtils.clamp(0.14 + 0.85 * slope, -0.09, 0.61), () =>
      goal.found ? view.yaw : heading()
    )
    return true
  }
  return {
    reset,
    pin,
    cycle,
    collect,
    face,
    get target() {
      return target()
    },
    get pinned() {
      return selected
    }
  }
}
