// Carry the crowned slot's bonus craft essences over to the newly chosen grand
// slot. The target keeps any bonus CE it already owns; otherwise it inherits the
// old grand's copy and the old slot releases it, so the grand never ends up with
// two normal CEs or with reward/bond slots stranded on a normal member.
export function moveGrandExtraCes(from, to) {
  if (!from || !to || from === to) return
  if (!to.ceId && from.ceId) {
    to.ceId = from.ceId
    to.ceMlb = from.ceMlb
    to.ceImgOk = from.ceImgOk
    from.ceId = 0
    from.ceMlb = true
  }
  if (to.ceRewardId) {
    from.ceRewardId = 0
  } else if (from.ceRewardId) {
    to.ceRewardId = from.ceRewardId
    to.ceRewardMlb = from.ceRewardMlb
    from.ceRewardId = 0
  }
  if (to.ceBondId) {
    from.ceBondId = 0
  } else if (from.ceBondId) {
    to.ceBondId = from.ceBondId
    to.ceBondMlb = from.ceBondMlb
    from.ceBondId = 0
  }
}
