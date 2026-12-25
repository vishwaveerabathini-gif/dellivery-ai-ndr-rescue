import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25000,
});

export function getOperatorHeaders() {
  const key = sessionStorage.getItem('dellivery_operator_key') || '';
  const name = sessionStorage.getItem('dellivery_operator_name') || 'ops-agent';
  return key ? { 'x-operator-key': key, 'x-operator-name': name } : {};
}
