<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue';
import { getKit } from './kit/audio';
import { feel, Stage } from './kit/stage';
import { BallToy } from './toys/ball/view';

const STAGES = ['Start', 'Middle', 'Late'];

const playing = ref(false);
const power = ref(1);
const sound = ref(true);
const calm = ref(feel.calm);
const canvas = ref<HTMLCanvasElement | null>(null);

let stage: Stage | null = null;
let toy: BallToy | null = null;

async function open(): Promise<void> {
  getKit()?.resume(); // a click: the one moment a page may start its sound
  close();
  playing.value = true;
  await nextTick();
  if (!canvas.value) return;
  toy = new BallToy(power.value);
  stage = new Stage(canvas.value, toy);
}

function close(): void {
  stage?.stop();
  stage = null;
  toy = null;
  playing.value = false;
}

function setPower(p: number): void {
  power.value = p;
  toy?.setPower(p);
}

function toggleSound(): void {
  sound.value = !sound.value;
  feel.sound = sound.value;
  getKit()?.mute(!sound.value);
}

function toggleCalm(): void {
  calm.value = !calm.value;
  feel.calm = calm.value;
}

function onKey(e: KeyboardEvent): void {
  if (!playing.value) return;
  if (e.key === 'r' || e.key === 'R') toy?.renew();
  else if (e.key === '1' || e.key === '2' || e.key === '3') setPower(Number(e.key) - 1);
  else if (e.key === 'Escape') close();
}
window.addEventListener('keydown', onKey);
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  close();
});
</script>

<template>
  <div v-if="!playing" class="menu">
    <h1>Wrecking ball</h1>
    <p class="lead">One hand action and nothing else. No upgrades, no goals.</p>
    <div class="cards">
      <button class="card" data-toy="ball" @click="open">
        <div class="art">
          <svg viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#1b1c40" /><stop offset="0.6" stop-color="#9a4c69" /><stop offset="1" stop-color="#ffd08a" />
              </linearGradient>
            </defs>
            <rect width="320" height="150" fill="url(#sky)" />
            <circle cx="236" cy="112" r="22" fill="#ffe9b8" />
            <rect y="128" width="320" height="22" fill="#1a1530" />
            <g fill="#cc5a41"><rect x="196" y="56" width="34" height="72" /><rect x="238" y="80" width="30" height="48" /></g>
            <g fill="#cdc6bc"><rect x="192" y="52" width="42" height="6" /><rect x="234" y="76" width="38" height="6" /></g>
            <path d="M70 10 L150 78" stroke="#151826" stroke-width="5" stroke-dasharray="7 5" stroke-linecap="round" />
            <circle cx="158" cy="86" r="20" fill="#2c3140" /><circle cx="151" cy="79" r="6" fill="#8a94a8" />
            <g fill="#cc5a41"><rect x="182" y="70" width="12" height="7" transform="rotate(-24 188 73)" /><rect x="176" y="96" width="10" height="6" transform="rotate(31 181 99)" /></g>
          </svg>
        </div>
        <h2>Play</h2>
        <p>Move the mouse. A heavy ball swings on its chain, towers fall, dynamite does the rest.</p>
      </button>
    </div>
    <div class="foot">1, 2, 3 change the stage · R makes a new site · Esc comes back here</div>
  </div>

  <div v-else class="stage">
    <canvas ref="canvas"></canvas>
    <div class="strip">
      <button data-act="back" @click="close">← Back</button>
      <span class="sep"></span>
      <button v-for="(name, i) in STAGES" :key="name" :class="{ on: power === i }" :data-stage="i" @click="setPower(i)">{{ name }}</button>
      <span class="sep"></span>
      <button data-act="new" @click="toy?.renew()">New</button>
      <button :class="{ on: sound }" @click="toggleSound">Sound</button>
      <button :class="{ on: calm }" title="No shake, no slow motion, no flashes" @click="toggleCalm">Calm</button>
    </div>
  </div>
</template>
