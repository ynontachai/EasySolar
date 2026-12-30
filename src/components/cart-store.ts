"use client";

import { useSyncExternalStore } from "react";
import { addLine, restoreCart, type CartLine } from "@/domain/commerce/cart";

const storageKey = "easysolar.cart.v1";
const listeners = new Set<() => void>();
let items: CartLine[] | undefined;

function readCart() {
  if (!items) {
    try {
      items = restoreCart(JSON.parse(sessionStorage.getItem(storageKey) ?? "[]"));
    } catch {
      items = [];
    }
  }
  return items;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useCart() {
  return useSyncExternalStore(subscribe, readCart, () => undefined);
}

export function replaceCart(next: CartLine[]) {
  items = next;
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // The in-memory cart still works during client navigation if storage is disabled.
  }
  listeners.forEach((listener) => listener());
}

export function addToCart(item: CartLine) {
  const next = addLine(readCart(), item);
  if (!next) return false;
  replaceCart(next);
  return true;
}
