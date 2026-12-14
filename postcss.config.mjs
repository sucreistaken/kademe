import examScale from "./src/styles/postcss-exam-scale.cjs";

const config = {
  plugins: [
    "@tailwindcss/postcss",
    // After Tailwind: the exam's arbitrary px/rem sizes follow --exam-scale (src/styles/postcss-exam-scale.cjs). Passed
    // as the plugin itself, not a path: Turbopack requires a string plugin from its own build folder, where a relative
    // path is not found.
    examScale,
  ],
};

export default config;
