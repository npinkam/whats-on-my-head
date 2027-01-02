export default defineNuxtConfig({
  devtools: { enabled: true },

  // The page is a WebGL scene that follows the visitor's clock, so a server has nothing to render.
  routeRules: { '/**': { ssr: false } },

  modules: [
    '@nuxtjs/tailwindcss',
    '@nuxt/eslint',
  ],

  css: ['@fontsource-variable/gabarito'],

  tailwindcss: { cssPath: '~/assets/main.css' },

  app: {
    head: {
      title: 'What\'s on my head',
      htmlAttrs: { lang: 'en' },
      meta: [{ name: 'description', content: 'See every satellite above you right now.' }],
    },
  },

  typescript: {
    strict: true,
    typeCheck: true,
  },

  runtimeConfig: {
    public: {
      catalogUrl: `${process.env.NUXT_PUBLIC_API_BASE || 'http://localhost:8000'}/api/satellites`,
    },
  },

  compatibilityDate: '2024-11-01',
})
