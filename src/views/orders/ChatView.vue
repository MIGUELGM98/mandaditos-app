<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import TopBar from '@/components/layout/TopBar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import StatusBadge from '@/components/ui/StatusBadge.vue';
import { useToast } from '@/composables/useToast';
import { backend } from '@/services/backend.service';
import { useRealtimeStore, useSessionStore } from '@/store';
import { formatTime } from '@/utils/format';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const rt = useRealtimeStore();

const order = computed(() => rt.orderById(String(route.params.id)));
const asDriver = computed(() => order.value?.driverId === session.user?.id);
/** El jefe de grupo lee el chat pero no escribe */
const readOnly = computed(() => session.isAdmin);
/** De qué lado va cada burbuja: lo mío a la derecha (al jefe: el repartidor a la derecha) */
const isRight = (senderId: string) =>
  readOnly.value
    ? senderId === order.value?.driverId
    : senderId === session.user?.id;
const messages = computed(() =>
  order.value ? rt.messagesFor(order.value.id) : []
);
const otherName = computed(() =>
  order.value
    ? asDriver.value
      ? order.value.clientName
      : order.value.driverName
    : ''
);

const { dismissTo } = useToast();
const text = ref('');
const listEl = ref<HTMLElement | null>(null);

const quickReplies = computed(() =>
  asDriver.value
    ? [
        'Voy en camino 🛵',
        'Ya llegué 👋',
        'No hay ese producto, ¿lo cambio?',
        'Te mando foto del ticket 🧾',
      ]
    : [
        '¿Por dónde vienes?',
        'Te espero afuera 🏠',
        'Gracias 🙏',
        '¿Cuánto salió?',
      ]
);

function scrollDown() {
  nextTick(() =>
    listEl.value?.scrollTo({
      top: listEl.value.scrollHeight,
      behavior: 'smooth',
    })
  );
}

function send(value = text.value) {
  const u = session.user;
  if (!u || !order.value || !value.trim()) {
    return;
  }
  backend.sendMessage(order.value.id, u.id, u.name, value);
  text.value = '';
}

watch(
  () => messages.value.length,
  () => {
    if (order.value) {
      session.markRead(order.value.id);
    }
    scrollDown();
  }
);
onMounted(() => {
  if (order.value) {
    session.markRead(order.value.id);
    dismissTo(`/orders/${order.value.id}/chat`);
  }
  scrollDown();
});
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar
      :title="otherName || 'Chat'"
      :subtitle="order?.code"
      :back="order ? `/orders/${order.id}` : true"
    >
      <template #right>
        <StatusBadge v-if="order" :status="order.status" />
      </template>
    </TopBar>

    <div
      v-if="!order"
      class="flex flex-1 flex-col items-center justify-center gap-3"
    >
      <p class="text-ink-soft">Este chat no existe.</p>
      <AppButton @click="router.push(session.homeRoute)"
        >Ir al inicio</AppButton
      >
    </div>

    <template v-else>
      <div ref="listEl" class="scroll-area flex-1 space-y-2 px-3 py-4">
        <p
          class="mx-auto mb-2 w-fit rounded-full bg-white px-3 py-1 text-center text-[11px] text-ink-mute shadow-sm"
        >
          Chat del pedido {{ order.code }}
        </p>
        <div
          v-for="m in messages"
          :key="m.id"
          class="flex"
          :class="isRight(m.senderId) ? 'justify-end' : 'justify-start'"
        >
          <div
            class="max-w-[78%] rounded-2xl px-3.5 py-2 text-[15px] shadow-sm"
            :class="
              isRight(m.senderId)
                ? 'rounded-br-md bg-primary text-white'
                : 'rounded-bl-md bg-white text-ink'
            "
          >
            <p v-if="readOnly" class="text-[11px] font-semibold opacity-75">
              {{ m.senderName }}
            </p>
            <p class="whitespace-pre-line break-words">{{ m.text }}</p>
            <p
              class="mt-0.5 text-right text-[10px]"
              :class="isRight(m.senderId) ? 'text-white/70' : 'text-ink-mute'"
            >
              {{ formatTime(m.createdAt) }}
            </p>
          </div>
        </div>
        <p
          v-if="!messages.length"
          class="pt-10 text-center text-sm text-ink-mute"
        >
          Escríbele a {{ otherName }} si necesitas algo 👇
        </p>
      </div>

      <p
        v-if="readOnly"
        class="shrink-0 border-t border-gray-100 bg-white px-4 py-3 text-center text-xs text-ink-mute"
      >
        👀 Vista de jefe de grupo: puedes leer la conversación, no escribir.
      </p>
      <div
        v-else
        class="shrink-0 border-t border-gray-100 bg-white px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2"
      >
        <div class="scroll-area mb-2 flex gap-2 overflow-x-auto">
          <button
            v-for="q in quickReplies"
            :key="q"
            type="button"
            class="chip shrink-0 border border-gray-200 bg-white py-1.5 text-ink-soft hover:border-primary"
            @click="send(q)"
          >
            {{ q }}
          </button>
        </div>
        <form class="flex items-center gap-2" @submit.prevent="send()">
          <input
            v-model="text"
            class="input rounded-full py-2.5"
            placeholder="Escribe un mensaje…"
            maxlength="500"
          />
          <button
            type="submit"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-lg text-white disabled:opacity-40"
            :disabled="!text.trim()"
            aria-label="Enviar"
          >
            ➤
          </button>
        </form>
      </div>
    </template>
  </div>
</template>
