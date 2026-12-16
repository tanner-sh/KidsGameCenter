import {
  marimba,
  chime,
  woodClick,
  whoosh,
  boing,
  fanfare,
  speak,
  silence,
} from '../../sdk/audio'

// 自然木质骰子翻滚声：轻微随机音高的木块轻敲
export function diceTick(i = 0) {
  woodClick(620 + (i % 3) * 90 + Math.random() * 60, 0.11)
}

// 骰子落定：五声音阶温暖木琴 + 掷出 6 时加星光风铃
export function diceLand(n: number) {
  const pentatonic = [392, 440, 523.25, 587.33, 659.25, 783.99]
  const f = pentatonic[(n - 1) % 6]
  marimba(f, 0.28, 0.16)
  if (n === 6) {
    chime(f * 2, 0.42, 0.1, 0.06)
    chime(f * 2.5, 0.45, 0.08, 0.13)
  }
}

// 小飞船发射：柔和气浪 + 上升木琴三连音
export function takeoffSfx() {
  whoosh(300, 1750, 0.32, 0.14)
  marimba(392, 0.22, 0.13, 0.04)
  marimba(523.25, 0.24, 0.14, 0.11)
  chime(783.99, 0.36, 0.09, 0.18)
}

// 飞船逐格跳动：清脆圆润的五声木琴台阶
export function hopSfx(step = 0) {
  const scale = [440, 493.88, 523.25, 587.33, 659.25, 783.99, 880]
  marimba(scale[step % scale.length], 0.15, 0.13)
}

// 同色加速 / 虫洞跃迁：星光风铃琶音 + 柔和穿梭风声
export function boostSfx() {
  whoosh(520, 2400, 0.36, 0.13)
  ;[587.33, 783.99, 1046.5, 1318.5].forEach((f, i) => chime(f, 0.38, 0.09, i * 0.065))
}

// 神秘奇遇盲盒 / 超级推进 / 能量护盾
export function magicSfx() {
  ;[659.25, 880, 1174.66, 1567.98].forEach((f, i) => chime(f, 0.42, 0.095, i * 0.06))
}

// 亲子太空击掌
export function highFiveSfx() {
  woodClick(920, 0.16, 0)
  marimba(523.25, 0.22, 0.14, 0.04)
  marimba(659.25, 0.24, 0.14, 0.1)
  chime(1046.5, 0.4, 0.1, 0.16)
}

// 柔和碰碰船：俏皮弹簧声，不吓到小朋友
export function bumpSfx() {
  boing(440, 195, 0.32, 0.14)
}

// 飞船安全抵达太空站
export function goalSfx() {
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => marimba(f, 0.32, 0.15, i * 0.085))
  chime(1567.98, 0.55, 0.1, 0.28)
}

export function winSfx() {
  fanfare('record')
}

export function tapSfx() {
  marimba(587.33, 0.16, 0.11)
}

// 使用项目预录制的自然人声语音，不再使用机械化浏览器朗读
export function voiceCue(kind: 'great' | 'gold' | 'again' | 'finish' | 'combo') {
  speak(kind)
}

export function stopSay() {
  silence()
}
