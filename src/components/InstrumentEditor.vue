<script setup lang="ts">
import { ref } from 'vue'
import type { Instrument } from '../core/types'

const props = defineProps<{ source: Instrument; onSave: (instrument: Instrument) => string; onRemove: (id: string) => string }>()
const emit = defineEmits<{ close: [] }>()
const item = ref({ ...props.source })
const confirm = ref(false)
const error = ref('')
function save() {
  const message = props.onSave(item.value)
  if (message) error.value = message
  else emit('close')
}
function remove() {
  if (!confirm.value) {
    confirm.value = true
    return
  }
  const message = props.onRemove(item.value.id)
  if (message) error.value = message
  else emit('close')
}
</script>

<template>
  <div class="edit-layer" @keydown.esc="$emit('close')">
    <section class="edit-sheet" role="dialog" aria-modal="true" aria-labelledby="instrument-heading">
      <div class="editor-title"><h2 id="instrument-heading">{{ source.id ? '编辑照度计' : '登记照度计' }}</h2><AppButton @click="$emit('close')">关闭</AppButton></div>
      <form class="form-grid" novalidate @submit.prevent="save">
        <label class="field"><span>仪器编号<small>送检单编号，测光记录按此关联</small></span><input v-model="item.id" :disabled="Boolean(source.id)" /></label>
        <label class="field"><span>仪器名称</span><input v-model="item.name" /></label>
        <div class="form-grid compact">
          <label class="field"><span>故障起点</span><input v-model="item.faultStart" type="datetime-local" /></label>
          <label class="field"><span>故障终点</span><input v-model="item.faultEnd" type="datetime-local" /></label>
        </div>
        <label class="field"><span>校正系数<small>送检后读数乘以该系数</small></span><input v-model.number="item.factor" type="number" min="0.5" max="2" step="0.01" /></label>
        <label class="field"><span>备注</span><textarea v-model="item.note" rows="2" /></label>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <div class="actions action-row"><AppButton primary type="submit">保存仪器</AppButton>
          <AppButton v-if="source.id" @click="remove">{{ confirm ? '确认删除' : '删除仪器' }}</AppButton>
        </div>
      </form>
      <p v-if="!source.id" class="muted">登记后即可在测光记录上填写仪器编号与测量日期，并据此试算校正。</p>
    </section>
  </div>
</template>
