import next from "eslint-config-next";

const config = [...next, { ignores: [".next/**", "node_modules/**", "mobile/**"] }];

export default config;
