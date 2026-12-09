<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import GroupDriverRow from '@/components/admin/GroupDriverRow.vue';
import BottomNav from '@/components/layout/BottomNav.vue';
import TopBar from '@/components/layout/TopBar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAdminStore } from '@/store';

const admin = useAdminStore();
const router = useRouter();
const query = ref('');

const list = computed(() => {
  const q = query.value.trim().toLowerCase();
  return admin.monitored.filter(
    (d) =>
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.phone.includes(q.replace(/\D/g, '') || '~')
  );
});

onMounted(() => admin.refresh());
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar
      title="Mis repartidores"
      :subtitle="`${admin.drivers.length} en tu grupo`"
    >
      <template #right>
        <AppButton size="sm" @click="router.push('/admin/drivers/new')"
          >+ Agregar</AppButton
        >
      </template>
    </TopBar>
    <div class="scroll-area flex-1 space-y-3 p-4">
      <input
        v-model="query"
        class="input"
        placeholder="Buscar por nombre o teléfono"
      />
      <div class="card p-1.5">
        <GroupDriverRow
          v-for="d in list"
          :key="d.id"
          :driver="d"
          @select="router.push(`/admin/drivers/${d.id}`)"
        />
        <p
          v-if="admin.loading && !admin.loaded"
          class="p-6 text-center text-sm text-ink-mute"
        >
          Cargando…
        </p>
        <p
          v-else-if="!list.length"
          class="p-6 text-center text-sm text-ink-mute"
        >
          {{
            admin.drivers.length
              ? 'Nadie coincide con la búsqueda.'
              : 'Aún no tienes repartidores.'
          }}
        </p>
      </div>
      <p v-if="admin.error" class="field-error">{{ admin.error }}</p>
    </div>
    <BottomNav />
  </div>
</template>
