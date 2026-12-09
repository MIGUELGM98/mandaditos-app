<script setup lang="ts">
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { z } from 'zod';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { useSessionStore } from '@/store';

const session = useSessionStore();
const router = useRouter();

const showPassword = ref(false);
const serverError = ref<string | null>(null);

const schema = toTypedSchema(
  z.object({
    phone: z
      .string()
      .transform((v) => v.replace(/\D/g, ''))
      .refine((v) => v.length === 10, 'Escribe tu teléfono a 10 dígitos'),
    password: z.string().min(1, 'Escribe tu contraseña'),
  })
);

const { defineField, handleSubmit, errors, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: { phone: '', password: '' },
});
const [phoneValue, phoneAttrs] = defineField('phone');
const [password, passwordAttrs] = defineField('password');

const onSubmit = handleSubmit(async (v) => {
  serverError.value = null;
  try {
    await session.login(v.phone, v.password);
    router.push(session.homeRoute);
  } catch (e) {
    serverError.value = (e as Error).message;
  }
});
</script>

<template>
  <div class="scroll-area flex h-full flex-col bg-white">
    <div
      class="bg-gradient-to-br from-ink to-slate-700 px-6 pb-10 pt-10 text-white"
    >
      <div class="mb-4 flex items-center gap-3">
        <div
          class="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 text-3xl"
        >
          🛵
        </div>
        <span
          class="rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wide"
        >
          Acceso para el equipo
        </span>
      </div>
      <h1 class="text-3xl font-extrabold">{{ appConfig.appName }}</h1>
      <p class="mt-1 text-white/85">
        Repartidores y jefes de grupo de {{ appConfig.city.name }}: entra para
        recibir pedidos o administrar tu grupo.
      </p>
    </div>

    <form
      class="-mt-5 flex flex-1 flex-col gap-5 rounded-t-3xl bg-white px-6 pb-8 pt-6"
      novalidate
      @submit="onSubmit"
    >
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
            placeholder="Tu contraseña"
            autocomplete="current-password"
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
          variant="dark"
          :loading="isSubmitting"
        >
          Entrar
        </AppButton>
        <p class="text-center text-xs text-ink-mute">
          A los repartidores les da su cuenta su jefe de grupo.
        </p>
        <div
          class="rounded-2xl bg-primary-soft p-3 text-center text-xs text-ink-soft"
        >
          <b class="text-ink">¿Quieres pedir un mandado?</b> No necesitas
          cuenta: pídele por WhatsApp el link a tu servicio de mandados.
        </div>
      </div>
    </form>
  </div>
</template>
