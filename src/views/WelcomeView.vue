<script setup lang="ts">
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { useRouter } from 'vue-router';
import { z } from 'zod';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { useToast } from '@/composables/useToast';
import { useSessionStore } from '@/store';

const session = useSessionStore();
const router = useRouter();

const schema = toTypedSchema(
  z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Escribe tu nombre')
        .max(40, 'Máximo 40 caracteres'),
      role: z.enum(['client', 'driver']),
      vehicle: z.string().trim().max(40, 'Máximo 40 caracteres').optional(),
    })
    .superRefine((v, ctx) => {
      if (v.role === 'driver' && !v.vehicle) {
        ctx.addIssue({
          code: 'custom',
          path: ['vehicle'],
          message: 'Describe tu moto',
        });
      }
    })
);

const { defineField, handleSubmit, errors, values, isSubmitting } = useForm({
  validationSchema: schema,
  initialValues: { name: '', role: 'client' as const, vehicle: '' },
});
const [name, nameAttrs] = defineField('name');
const [role] = defineField('role');
const [vehicle, vehicleAttrs] = defineField('vehicle');

const { toast } = useToast();

const onSubmit = handleSubmit(async (v) => {
  try {
    await session.login(v.name, v.role, v.vehicle);
    router.push(session.homeRoute);
  } catch {
    toast({
      icon: '⚠️',
      title: 'No se pudo conectar con el servidor',
      body: 'Revisa tu internet e intenta de nuevo',
    });
  }
});

const roles = [
  {
    value: 'client',
    icon: '🛍️',
    title: 'Quiero pedir',
    text: 'Encuentra un repartidor cerca y pide tu mandado',
  },
  {
    value: 'driver',
    icon: '🛵',
    title: 'Soy repartidor',
    text: 'Recibe solicitudes y gana por cada entrega',
  },
] as const;
</script>

<template>
  <div class="scroll-area flex h-full flex-col bg-white">
    <div
      class="bg-gradient-to-br from-primary to-primary-dark px-6 pb-10 pt-12 text-white"
    >
      <div
        class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 text-3xl"
      >
        🛵
      </div>
      <h1 class="text-3xl font-extrabold">{{ appConfig.appName }}</h1>
      <p class="mt-1 text-white/85">
        Tus mandados y entregas con repartidores en moto de
        {{ appConfig.city.name }}.
      </p>
    </div>

    <form
      class="-mt-5 flex flex-1 flex-col gap-5 rounded-t-3xl bg-white px-6 pb-8 pt-6"
      @submit="onSubmit"
    >
      <div>
        <label class="label" for="name">¿Cómo te llamas?</label>
        <input
          id="name"
          v-model="name"
          v-bind="nameAttrs"
          class="input"
          placeholder="Tu nombre"
          autocomplete="given-name"
        />
        <p v-if="errors.name" class="field-error">{{ errors.name }}</p>
      </div>

      <div>
        <span class="label">¿Cómo quieres usar la app?</span>
        <div class="grid grid-cols-2 gap-3">
          <button
            v-for="r in roles"
            :key="r.value"
            type="button"
            class="rounded-2xl border-2 p-3.5 text-left transition"
            :class="
              role === r.value
                ? 'border-primary bg-primary-soft'
                : 'border-gray-200'
            "
            @click="role = r.value"
          >
            <div class="text-2xl">{{ r.icon }}</div>
            <div class="mt-1 font-bold">{{ r.title }}</div>
            <div class="text-xs text-ink-soft">{{ r.text }}</div>
          </button>
        </div>
      </div>

      <div v-if="values.role === 'driver'">
        <label class="label" for="vehicle">Tu moto</label>
        <input
          id="vehicle"
          v-model="vehicle"
          v-bind="vehicleAttrs"
          class="input"
          placeholder="Ej. Italika FT150 roja"
        />
        <p v-if="errors.vehicle" class="field-error">{{ errors.vehicle }}</p>
      </div>

      <div class="mt-auto space-y-3">
        <AppButton type="submit" size="lg" block :loading="isSubmitting"
          >Entrar</AppButton
        >
        <p class="text-center text-xs text-ink-mute">
          Tip: abre otra pestaña y entra con el otro rol para probar pedidos en
          tiempo real.
        </p>
      </div>
    </form>
  </div>
</template>
