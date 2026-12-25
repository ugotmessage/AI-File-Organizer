/** Pure keyboard transition, shared by browser and test. */
export function transition(state, key, count) {
  if (!count) return {index:0, open:false};
  switch (key) {
    case "ArrowDown": return {...state,index:Math.min(count-1,state.index+1)};
    case "ArrowUp": return {...state,index:Math.max(0,state.index-1)};
    case " ": return {...state,open:!state.open};
    case "Escape": return {...state,open:false};
    default: return state;
  }
}
