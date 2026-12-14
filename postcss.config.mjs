const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    // After Tailwind: the exam's arbitrary px/rem sizes follow --exam-scale (src/styles/postcss-exam-scale.cjs).
    "./src/styles/postcss-exam-scale.cjs": {},
  },
};

export default config;
