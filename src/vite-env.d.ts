/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CITY_NAME?: string;
  readonly VITE_CITY_LAT?: string;
  readonly VITE_CITY_LNG?: string;
  readonly VITE_BOT_COUNT?: string;
  readonly VITE_SIM_TIME_SCALE?: string;
  readonly VITE_USE_OSRM?: string;
  readonly VITE_OSRM_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
