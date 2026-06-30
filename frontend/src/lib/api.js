import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

export const adminApi = () => {
  const token = localStorage.getItem("vibs_admin_token");
  return axios.create({
    baseURL: API,
    headers: { Authorization: `Bearer ${token}` },
  });
};

export const WA_FALLBACK = "919999999999";

export const buildWhatsAppLink = (number, message) => {
  const n = (number || WA_FALLBACK).replace(/\D/g, "");
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`;
};
