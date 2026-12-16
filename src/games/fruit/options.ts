import type { InjectionKey, Ref } from 'vue'
export const optionsKey: InjectionKey<{ home: () => void; gesture: Ref<boolean>; timed: Ref<boolean> }> =
  Symbol('fruit')
