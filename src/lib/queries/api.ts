// Modificado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager): tela de chat. Ver NOSSO-MANAGER.md.
import axios from "axios";

import { getToken, TOKEN_ID } from "./token";

export const api = axios.create({
  timeout: 30000,
});

api.interceptors.request.use(
  async (config) => {
    const apiUrl = getToken(TOKEN_ID.API_URL);
    if (apiUrl) {
      config.baseURL = apiUrl.toString();
    }

    if (!config.headers.apiKey || config.headers.apiKey === "") {
      const token = getToken(TOKEN_ID.INSTANCE_TOKEN);
      if (token) {
        config.headers.apikey = `${token}`;
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

export const apiGlobal = axios.create({
  timeout: 30000,
});

apiGlobal.interceptors.request.use(
  async (config) => {
    const apiUrl = getToken(TOKEN_ID.API_URL);
    if (apiUrl) {
      config.baseURL = apiUrl.toString();
    }

    if (!config.headers.apiKey || config.headers.apiKey === "") {
      const token = getToken(TOKEN_ID.TOKEN);
      if (token) {
        config.headers.apikey = `${token}`;
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

/**
 * Leitura da tela de chat: com a chave global do login (vale para qualquer
 * instância, então a troca rápida de instância não depende do token gravado pelo
 * Dashboard); sem ela (modo embutido), o token da instância, como antes.
 */
export const chatClient = () => (getToken(TOKEN_ID.TOKEN) ? apiGlobal : api);
