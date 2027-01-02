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
      script: process.env.GOATCOUNTER_URL
        ? [{ 'src': 'https://gc.zgo.at/count.js', 'async': true, 'data-goatcounter': process.env.GOATCOUNTER_URL }]
        : [],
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
