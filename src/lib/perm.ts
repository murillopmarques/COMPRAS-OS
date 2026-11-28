import type { Prisma, User, Settings } from "@prisma/client";

export const canManagePurchases = (u: User) => u.isAdmin || u.isBuyer;
export const canConfirmArrival = (u: User) => u.isAdmin || u.isBuyer || u.canReceive;

export function seesAll(u: User, s: Settings) {
  return u.isAdmin || u.isBuyer || u.canReceive || u.seeAll || s.techSeeAll;
}

/** Filtro de solicitações que o usuário pode ver. */
export function requestScope(u: User, s: Settings): Prisma.RequestWhereInput {
  return seesAll(u, s) ? {} : { requesterId: u.id };
}

/** Filtro de compras que o usuário pode ver (as que têm item de uma solicitação dele). */
export function purchaseScope(u: User, s: Settings): Prisma.PurchaseWhereInput {
  return seesAll(u, s) ? {} : { items: { some: { request: { requesterId: u.id } } } };
}
