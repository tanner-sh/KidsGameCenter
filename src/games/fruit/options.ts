import type { InjectionKey, Ref } from 'vue'
export const fruitModes = {
  free: '欢乐果园',
  timed: '60 秒挑战',
  juice: '果汁小铺',
  training: '水果训练营',
  duo: '双人合作',
}
export type FruitMode = keyof typeof fruitModes
export const optionsKey: InjectionKey<{
  home: () => void
  gesture: Ref<boolean>
  timed: Ref<boolean>
  mode: Ref<FruitMode>
}> = Symbol('fruit')
