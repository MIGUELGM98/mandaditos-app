<script setup lang="ts">
import { toTypedSchema } from '@vee-validate/zod';
import { useForm } from 'vee-validate';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { z } from 'zod';
import TopBar from '@/components/layout/TopBar.vue';
import AppButton from '@/components/ui/AppButton.vue';
import { appConfig } from '@/config/app.config';
import { useAdminStore } from '@/store';
import type { GroupDriver } from '@/types';
import { firstName, formatPhone, friendlyPassword } from '@/utils/format';

const admin = useAdminStore();
const router = useRouter();

const serverError = ref<string | null>(null);
const created = ref<{ driver: GroupDriver; password: string } | null>(null);
const copied = ref(false);

const schema = toTypedSchema(
  z.object({
    name: z.string().trim().min(2, 'Escribe su nombre').max(40),
    phone: z
      .string()
      .transform((v) => v.replace(/\D/g, ''))
      .refine((v) => v.length === 10, 'Teléfono a 10 dígitos'),
    vehicle: z.string().trim().min(2, 'Describe su moto').max(40),
    password: z.string().min(8, 'Mínimo 8 caracteres').max(72),
  })
);

const { defineField, handleSubmit, errors, isSubmitting, setFieldValue } =
  useForm({
    validationSchema: schema,
    initialValues: {
      name: '',
      phone: '',
      vehicle: '',
      password: friendlyPassword(),
    },
  });
const [name, nameAttrs] = defineField('name');
const [phone, phoneAttrs] = defineField('phone');
const [vehicle, vehicleAttrs] = defineField('vehicle');
const [password, passwordAttrs] = defineField('password');

const onSubmit = handleSubmit(async (v) => {
  serverError.value = null;
  try {
    const driver = await admin.createDriver(v);
    created.value = { driver, password: v.password };
  } catch (e) {
    serverError.value = (e as Error).message;
  }
});

const accessText = computed(() => {
  if (!created.value) {
    return '';
  }
  const { driver, password: pw } = created.value;
  return (
    `Hola ${firstName(driver.name)}, ya tienes acceso a ${appConfig.appName} como repartidor 🛵\n` +
    `Entra a ${window.location.origin}\n` +
    `Teléfono: ${driver.phone}\nContraseña: ${pw}`
  );
});

const whatsappUrl = computed(() =>
  created.value
    ? `https://wa.me/52${created.value.driver.phone}?text=${encodeURIComponent(accessText.value)}`
    : '#'
);

async function copy() {
  await navigator.clipboard.writeText(accessText.value);
  copied.value = true;
}
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <TopBar
      title="Agregar repartidor"
      subtitle="Queda en tu grupo"
      back="/admin/drivers"
    />

    <div v-if="created" class="scroll-area flex-1 space-y-4 p-4">
      <div class="card space-y-3 p-5 text-center">
        <div class="text-4xl">✅</div>
        <h2 class="text-lg font-bold">
          {{ created.driver.name }} ya está en tu grupo
        </h2>
        <p class="text-sm text-ink-soft">
          Mándale sus datos de acceso. La contraseña no se vuelve a mostrar; si
          la pierde, la cambias desde su perfil.
        </p>
        <div class="rounded-xl bg-surface p-3 text-left text-sm">
          <div>
            <span class="text-ink-mute">Teléfono:&nbsp;</span>
            <b>{{ formatPhone(created.driver.phone) }}</b>
          </div>
          <div>
            <span class="text-ink-mute">Contraseña:&nbsp;</span>
            <b class="font-mono">{{ created.password }}</b>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <AppButton variant="ghost" @click="copy">{{
            copied ? '¡Copiado!' : 'Copiar'
          }}</AppButton>
          <a
            :href="whatsappUrl"
            target="_blank"
            rel="noopener"
            class="inline-flex h-11 items-center justify-center rounded-xl bg-[#25D366] px-4 text-[15px] font-semibold text-white"
          >
            WhatsApp
          </a>
        </div>
      </div>
      <AppButton
        block
        @click="router.push(`/admin/drivers/${created.driver.id}`)"
      >
        Ver su perfil
      </AppButton>
      <AppButton variant="ghost" block @click="router.go(0)"
        >Agregar otro</AppButton
      >
    </div>

    <form
      v-else
      class="scroll-area flex-1 space-y-4 p-4"
      novalidate
      @submit="onSubmit"
    >
      <section class="card space-y-4 p-4">
        <div>
          <label class="label" for="name">Nombre</label>
          <input
            id="name"
            v-model="name"
            v-bind="nameAttrs"
            class="input"
            placeholder="Nombre y apellido"
          />
          <p v-if="errors.name" class="field-error">{{ errors.name }}</p>
        </div>
        <div>
          <label class="label" for="phone">Teléfono (con este entra)</label>
          <input
            id="phone"
            v-model="phone"
            v-bind="phoneAttrs"
            class="input"
            type="tel"
            inputmode="tel"
            placeholder="10 dígitos"
          />
          <p v-if="errors.phone" class="field-error">{{ errors.phone }}</p>
        </div>
        <div>
          <label class="label" for="vehicle">Moto</label>
          <input
            id="vehicle"
            v-model="vehicle"
            v-bind="vehicleAttrs"
            class="input"
            placeholder="Ej. Italika FT150 roja"
          />
          <p v-if="errors.vehicle" class="field-error">{{ errors.vehicle }}</p>
        </div>
        <div>
          <label class="label" for="password">Contraseña inicial</label>
          <div class="flex gap-2">
            <input
              id="password"
              v-model="password"
              v-bind="passwordAttrs"
              class="input font-mono"
            />
            <AppButton
              variant="ghost"
              @click="setFieldValue('password', friendlyPassword())"
            >
              Otra
            </AppButton>
          </div>
          <p v-if="errors.password" class="field-error">
            {{ errors.password }}
          </p>
        </div>
      </section>
      <p
        v-if="serverError"
        class="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-alert"
      >
        {{ serverError }}
      </p>
      <AppButton type="submit" size="lg" block :loading="isSubmitting"
        >Crear repartidor</AppButton
      >
    </form>
  </div>
</template>
