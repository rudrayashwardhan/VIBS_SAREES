import axios from "axios";

const BACKEND_URL = (process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "");
export const API = BACKEND_URL ? `${BACKEND_URL}/api` : "/api";

export const api = axios.create({ baseURL: API });

export const adminApi = () => {
  const token = localStorage.getItem("vibs_admin_token");
  return axios.create({
    baseURL: API,
    headers: { Authorization: `Bearer ${token}` },
  });
};

export const WA_FALLBACK = "919451588774";

export const formatWhatsAppDisplay = (number) => {
  const digits = (number || WA_FALLBACK).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+${digits}`;
};

export const buildWhatsAppLink = (number, message) => {
  const n = (number || WA_FALLBACK).replace(/\D/g, "");
  return `https://wa.me/${n}?text=${encodeURIComponent(message)}`;
};
