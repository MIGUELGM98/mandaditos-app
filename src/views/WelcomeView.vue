<script setup lang="ts">
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { z } from 'zod';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { useSessionStore } from '@/store';

const session = useSessionStore();
const router = useRouter();

type Audience = 'client' | 'team';
const AUDIENCE_KEY = 'mandaditos.audience';

const audience = ref<Audience>(
  localStorage.getItem(AUDIENCE_KEY) === 'team' ? 'team' : 'client'
);
const isTeam = computed(() => audience.value === 'team');
const mode = ref<'login' | 'register'>('login');
const showPassword = ref(false);
const serverError = ref<string | null>(null);

const phone = z
  .string()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v.length === 10, 'Escribe tu teléfono a 10 dígitos');

const schema = computed(() =>
  toTypedSchema(
    mode.value === 'login'
      ? z.object({
          phone,
          password: z.string().min(1, 'Escribe tu contraseña'),
          name: z.string().optional(),
        })
      : z.object({
          phone,
          password: z.string().min(8, 'Mínimo 8 caracteres').max(72),
          name: z.string().trim().min(2, 'Escribe tu nombre').max(40),
        })
  )
);

const { defineField, handleSubmit, errors, isSubmitting, resetForm } = useForm({
  validationSchema: schema,
  initialValues: { phone: '', password: '', name: '' },
});
const [phoneValue, phoneAttrs] = defineField('phone');
const [password, passwordAttrs] = defineField('password');
const [name, nameAttrs] = defineField('name');

function switchMode(next: 'login' | 'register') {
  mode.value = next;
  serverError.value = null;
  resetForm({
    values: { phone: phoneValue.value ?? '', password: '', name: '' },
  });
}

function switchAudience(next: Audience) {
  if (audience.value === next) {
    return;
  }
  audience.value = next;
  localStorage.setItem(AUDIENCE_KEY, next);
  switchMode('login');
}

const onSubmit = handleSubmit(async (v) => {
  serverError.value = null;
  try {
    if (mode.value === 'login') {
      await session.login(v.phone, v.password);
      // Each side of the screen only lets in its own kind of account.
      const role = session.user?.role;
      const wrongSide = isTeam.value ? role === 'client' : role !== 'client';
      if (wrongSide) {
        session.logout();
        serverError.value = isTeam.value
          ? 'Esta es una cuenta de cliente. Entra desde «Soy cliente».'
          : 'Esta es una cuenta del equipo. Entra desde «Soy del equipo».';
        return;
      }
    } else {
      await session.register(v.name ?? '', v.phone, v.password);
    }
    router.push(session.homeRoute);
  } catch (e) {
    serverError.value = (e as Error).message;
  }
});
</script>

<template>
  <div class="scroll-area flex h-full flex-col bg-white">
    <div
      class="bg-gradient-to-br px-6 pb-10 pt-10 text-white transition-colors"
      :class="isTeam ? 'from-ink to-slate-700' : 'from-primary to-primary-dark'"
    >
      <div class="mb-4 flex items-center gap-3">
        <div
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 text-3xl"
        >
          {{ isTeam ? '🛵' : '🛍️' }}
        </div>
        <span
          class="rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wide"
        >
          {{ isTeam ? 'Acceso para el equipo' : 'Acceso para clientes' }}
        </span>
      </div>
      <h1 class="text-3xl font-extrabold">{{ appConfig.appName }}</h1>
      <p class="mt-1 text-white/85">
        <template v-if="isTeam">
          Repartidores y jefes de grupo de {{ appConfig.city.name }}: entra para
          recibir pedidos o administrar tu grupo.
        </template>
        <template v-else>
          Tus mandados y entregas con repartidores en moto de
          {{ appConfig.city.name }}.
        </template>
      </p>
    </div>

    <form
      class="-mt-5 flex flex-1 flex-col gap-5 rounded-t-3xl bg-white px-6 pb-8 pt-6"
      novalidate
      @submit="onSubmit"
    >
      <div class="grid grid-cols-2 gap-3">
        <button
          v-for="a in [
            {
              v: 'client',
              icon: '🛍️',
              t: 'Soy cliente',
              d: 'Pido mandados',
            },
            {
              v: 'team',
              icon: '🛵',
              t: 'Soy del equipo',
              d: 'Repartidor o jefe de grupo',
            },
          ] as const"
          :key="a.v"
          type="button"
          class="rounded-2xl border-2 p-3 text-left transition"
          :class="
            audience === a.v
              ? a.v === 'team'
                ? 'border-ink bg-ink/5'
                : 'border-primary bg-primary-soft'
              : 'border-surface bg-surface'
          "
          :aria-pressed="audience === a.v"
          @click="switchAudience(a.v)"
        >
          <span class="text-xl">{{ a.icon }}</span>
          <span class="mt-1 block text-sm font-bold text-ink">{{ a.t }}</span>
          <span class="block text-xs text-ink-soft">{{ a.d }}</span>
        </button>
      </div>

      <div
        v-if="!isTeam"
        class="grid grid-cols-2 rounded-xl bg-surface p-1 text-sm font-semibold"
      >
        <button
          v-for="m in [
            { v: 'login', t: 'Iniciar sesión' },
            { v: 'register', t: 'Crear cuenta' },
          ] as const"
          :key="m.v"
          type="button"
          class="rounded-lg py-2 transition"
          :class="
            mode === m.v ? 'bg-white text-ink shadow-sm' : 'text-ink-mute'
          "
          @click="switchMode(m.v)"
        >
          {{ m.t }}
        </button>
      </div>

      <div v-if="mode === 'register'">
        <label class="label" for="name">¿Cómo te llamas?</label>
        <input
          id="name"
          v-model="name"
          v-bind="nameAttrs"
          class="input"
          placeholder="Tu nombre"
          autocomplete="name"
        />
        <p v-if="errors.name" class="field-error">{{ errors.name }}</p>
      </div>

      <div>
        <label class="label" for="phone">Teléfono</label>
        <input
          id="phone"
          v-model="phoneValue"
          v-bind="phoneAttrs"
          class="input"
          type="tel"
          inputmode="tel"
          placeholder="10 dígitos"
          autocomplete="tel-national"
        />
        <p v-if="errors.phone" class="field-error">{{ errors.phone }}</p>
      </div>

      <div>
        <label class="label" for="password">Contraseña</label>
        <div class="relative">
          <input
            id="password"
            v-model="password"
            v-bind="passwordAttrs"
            class="input pr-20"
            :type="showPassword ? 'text' : 'password'"
            :placeholder="
              mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'
            "
            :autocomplete="
              mode === 'register' ? 'new-password' : 'current-password'
            "
          />
          <button
            type="button"
            class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft"
            @click="showPassword = !showPassword"
          >
            {{ showPassword ? 'Ocultar' : 'Mostrar' }}
          </button>
        </div>
        <p v-if="errors.password" class="field-error">{{ errors.password }}</p>
      </div>

      <p
        v-if="serverError"
        class="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-alert"
      >
        {{ serverError }}
      </p>

      <div class="mt-auto space-y-3">
        <AppButton
          type="submit"
          size="lg"
          block
          :variant="isTeam ? 'dark' : 'primary'"
          :loading="isSubmitting"
        >
          {{
            mode === 'register'
              ? 'Crear mi cuenta de cliente'
              : isTeam
                ? 'Entrar al equipo'
                : 'Entrar'
          }}
        </AppButton>
        <p v-if="isTeam" class="text-center text-xs text-ink-mute">
          Las cuentas del equipo no se crean aquí: a los repartidores se las da
          su jefe de grupo, y a los jefes de grupo, el dueño de
          {{ appConfig.appName }}.
        </p>
        <p v-else class="text-center text-xs text-ink-mute">
          ¿Repartes o administras un grupo? Entra en «Soy del equipo».
        </p>
      </div>
    </form>
  </div>
</template>
