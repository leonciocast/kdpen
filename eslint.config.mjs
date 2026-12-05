import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  ...nextVitals,
  { ignores: [".next/**", "node_modules/**", "review/**", "next-env.d.ts"] },
  // Booktol chrome uses tiny fixed-size SVG icons and the logo from /public/pm; next/image adds nothing for them.
  { files: ["src/components/site/**", "src/app/upgrade/**"], rules: { "@next/next/no-img-element": "off" } },
];

export default config;
