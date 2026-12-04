<script setup lang="ts">
import { computed, ref } from 'vue'
import { emptyInstrument } from '../domain/instruments'
import { correctionAudit, evaluateCorrection, readingStateLabel, readingStateTone } from '../domain/correction'
import { previewStale } from '../core/correction'
import { useWorkspace, workspace } from '../store'
import type { Instrument } from '../core/types'
import InstrumentEditor from './InstrumentEditor.vue'

const app = useWorkspace()
const edited = ref<Instrument>()
const chosen = ref<string[]>([])
const error = ref('')
const message = ref('')

const editable = computed(() => app.state.role === 'operator')
const preview = computed(() => app.state.correction.preview)
const active = computed(() => app.state.correction.active)
const stale = computed(() => previewStale(app.state))
const chosenInstruments = computed(() => app.state.instruments.filter(item => chosen.value.includes(item.id)))
const canActivate = computed(() => Boolean(preview.value) && !stale.value && app.state.role === 'reviewer')
const live = computed(() => active.value
  ? evaluateCorrection(correctionAudit(app.state.items, active.value.instruments), active.value.instruments, app.state.instruments)
  : undefined)
const shown = computed(() => live.value ?? preview.value?.result)
const basisLabel = computed(() => active.value ? '生效校正（含补录读数）' : '试算预览')
const revised = computed(() => preview.value?.revisions ?? 0)

function toggle(id: string) {
  chosen.value = chosen.value.includes(id) ? chosen.value.filter(value => value !== id) : [...chosen.value, id]
}
function trial() {
  message.value = ''
  error.value = workspace.previewCorrection(chosen.value)
}
function refresh() {
  message.value = ''
  error.value = workspace.refreshPreview()
  if (!error.value) message.value = `已按当前记录重算，${preview.value?.revisions ?? 0} 条读数更新。`
}
function activate() {
  message.value = ''
  error.value = workspace.activateCorrection()
  if (!error.value) message.value = '已确认校正，排班将改用校正值；补录的故障期读数照此校正。'
}
function saveInstrument(source: Instrument) {
  return source.id && app.state.instruments.some(item => item.id === source.id)
    ? workspace.updateInstrument(source)
    : workspace.registerInstrument(source)
}
function openEdit(item?: Instrument) {
  edited.value = item ? { ...item } : emptyInstrument()
}
function displayDose(value: number) {
  return Number(value.toFixed(1))
}
</script>

<template>
    <div class="work-grid">
      <section class="panel">
        <div class="actions"><h2>照度计登记册</h2><AppButton v-if="editable" class="small-button" @click="openEdit()">登记仪器</AppButton></div>
        <div v-if="!app.state.instruments.length" class="empty">还没有登记照度计。先录入送检仪器和故障区间。</div>
        <ul v-else class="instrument-list">
          <li v-for="item in app.state.instruments" :key="item.id">
            <label class="instrument-pick"><input type="checkbox" :checked="chosen.includes(item.id)" @change="toggle(item.id)" /><strong>{{ item.id }}</strong><span>{{ item.name }}</span></label>
            <small>{{ item.faultStart.replace('T', ' ') }} → {{ item.faultEnd.replace('T', ' ') }} · 系数 {{ item.factor }}</small>
            <p v-if="item.note">{{ item.note }}</p>
            <div class="actions"><AppButton v-if="editable" class="small-button" @click="openEdit(item)">编辑</AppButton></div>
          </li>
        </ul>
        <div class="actions action-row">
          <AppButton primary :disabled="app.state.role === 'reader' || !chosenInstruments.length" @click="trial">试算校正</AppButton>
          <small v-if="chosenInstruments.length">已选 {{ chosenInstruments.length }} 台</small>
        </div>
      </section>

      <div class="result-stack">
        <section class="panel" data-testid="correction-status">
          <div class="actions"><h2>校正试算</h2>
            <StatusPill :tone="active ? 'good' : stale ? 'warn' : preview ? 'neutral' : 'neutral'">{{ active ? '校正已生效' : stale ? '预览已失效' : preview ? '待确认' : '尚未试算' }}</StatusPill>
          </div>
          <p v-if="!preview && !active">勾选已送检的照度计后试算。无仪器编号的旧记录会标待核，不参与校正。</p>
          <p v-if="active">已于 {{ active.at.slice(0, 16).replace('T', ' ') }} 确认，排班使用校正值并沿用故障区间；此后补录的故障期读数也会自动校正。</p>
          <p v-if="stale && !active">选定范围内的测光记录有补录或改动，当前预览已失效，请重算后再确认；范围外的录入不影响预览。</p>
          <p v-if="preview && !stale">试算于 {{ preview.at.slice(0, 16).replace('T', ' ') }} 生成，覆盖 {{ preview.instrumentIds.join('、') }}。</p>
          <p v-if="preview?.revisions">上次重算更新了 {{ revised }} 条读数。</p>
          <div class="actions action-row">
            <AppButton v-if="preview && stale && !active" primary :disabled="app.state.role === 'reader'" @click="refresh">重算试算</AppButton>
            <AppButton v-if="preview && canActivate && !active" primary @click="activate">确认校正并切换排班</AppButton>
            <AppButton v-if="preview && !stale && app.state.role !== 'reviewer'" :disabled="true">请切换到复核员确认</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="message" class="feedback" style="color: var(--good)">✓ {{ message }}</p>
        </section>

        <section v-if="shown" class="panel" data-testid="correction-lines">
          <div class="actions"><h2>测光读数校正明细</h2><StatusPill :tone="active ? 'good' : 'neutral'">{{ basisLabel }}</StatusPill></div>
          <p>原值合计 {{ displayDose(shown.rawDose) }} lx·h，校正后合计 {{ displayDose(shown.correctedDose) }} lx·h；{{ shown.affected }} 段需校正。跨过故障边界的时段只校正落在故障期的一截。</p>
          <div class="table-scroll"><table aria-label="测光读数校正明细">
            <thead><tr><th scope="col">记录</th><th scope="col">展柜</th><th scope="col">仪器</th><th scope="col">测量日期</th><th scope="col">原值</th><th scope="col">校正后</th><th scope="col">状态</th></tr></thead>
            <tbody><tr v-for="line in shown.lines" :key="line.itemId">
              <th scope="row">{{ line.name }}</th><td>{{ line.caseName }}</td><td>{{ line.instrument || '—' }}</td>
              <td>{{ line.measuredAt || '—' }}</td><td>{{ displayDose(line.rawDose) }}</td>
              <td>{{ line.state === 'pending' || line.state === 'none' ? '—' : displayDose(line.correctedDose) }}</td>
              <td><StatusPill :tone="readingStateTone(line.state)">{{ readingStateLabel(line.state, Boolean(active)) }}</StatusPill></td>
            </tr></tbody>
          </table></div>
          <ul class="correction-notes"><li v-for="line in shown.lines.filter(item => item.state === 'full' || item.state === 'partial' || item.state === 'pending')" :key="'note-' + line.itemId">
            <strong>{{ line.name }}</strong>{{ line.reason }}
          </li></ul>
        </section>
      </div>
    </div>
    <InstrumentEditor v-if="edited && editable" :source="edited" :on-save="saveInstrument"
      :on-remove="workspace.removeInstrument" @close="edited = undefined" />
</template>
