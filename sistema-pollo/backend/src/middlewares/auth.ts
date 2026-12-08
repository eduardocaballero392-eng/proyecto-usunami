import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { consultarUno } from '../config/database';
import { Rol, UsuarioSesion } from '../types';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

interface PayloadToken {
  sub: number;
  rol: Rol;
  nombre: string;
  /** Sólo en tokens de la estación de impresión: no sirven para el resto de la API. */
  alcance?: 'impresion';
}

/** Firma el token de sesión (personal: 8 h; mozos: un turno largo). */
export const firmarToken = (u: UsuarioSesion): string =>
  jwt.sign({ sub: u.id, rol: u.rol, nombre: u.nombre }, env.jwt.secreto, {
    expiresIn: (u.rol === 'MOZO' ? env.jwt.expiraMozo : env.jwt.expiraPersonal) as jwt.SignOptions['expiresIn'],
  });

/**
 * Token de la estación de impresión: dura meses (la página queda abierta siempre),
 * pero SÓLO da acceso a /api/impresion/* — nunca a pedidos, caja ni administración.
 */
export const firmarTokenEstacion = (u: UsuarioSesion): string =>
  jwt.sign({ sub: u.id, rol: u.rol, nombre: u.nombre, alcance: 'impresion' }, env.jwt.secreto, {
    expiresIn: env.impresion.expiraEstacion as jwt.SignOptions['expiresIn'],
  });

/** Verifica firma, alcance y que el usuario siga ACTIVO (desactivar a alguien corta su sesión al instante). */
const verificar = async (token: string | undefined, alcance: PayloadToken['alcance']): Promise<UsuarioSesion> => {
  if (!token) throw new UnauthorizedError('Debes iniciar sesión');

  let payload: PayloadToken;
  try {
    payload = jwt.verify(token, env.jwt.secreto) as unknown as PayloadToken;
  } catch {
    throw new UnauthorizedError('Tu sesión expiró. Vuelve a ingresar.');
  }
  if (payload.alcance !== alcance) throw new UnauthorizedError('Debes iniciar sesión');

  const usuario = await consultarUno<{ id_usuarios: number; nombre: string; rol: Rol; activo: number }>(
    'SELECT id_usuarios, nombre, rol, activo FROM usuarios WHERE id_usuarios = ?',
    [payload.sub]
  );
  if (!usuario || !usuario.activo) throw new UnauthorizedError('Tu usuario está desactivado');
  return { id: usuario.id_usuarios, nombre: usuario.nombre, rol: usuario.rol };
};

const tokenDeCabecera = (req: Request) => {
  const cabecera = req.headers.authorization;
  return cabecera?.startsWith('Bearer ') ? cabecera.slice(7) : undefined;
};

export const autenticar = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    req.usuario = await verificar(tokenDeCabecera(req), undefined);
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Autentica a la estación de impresión. Acepta el token también por ?token=
 * porque EventSource (la conexión permanente) no permite enviar cabeceras.
 */
export const autenticarEstacion = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const token = tokenDeCabecera(req) ?? (typeof req.query.token === 'string' ? req.query.token : undefined);
    const usuario = await verificar(token, 'impresion');
    if (usuario.rol !== 'ADMIN' && usuario.rol !== 'CAJERO') throw new ForbiddenError();
    req.usuario = usuario;
    next();
  } catch (error) {
    next(error);
  }
};

/** Permite el acceso sólo a los roles indicados. ADMIN siempre tiene acceso. */
export const permitir =
  (...roles: Rol[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const rol = req.usuario?.rol;
    if (!rol) return next(new UnauthorizedError());
    if (rol !== 'ADMIN' && !roles.includes(rol)) return next(new ForbiddenError());
    next();
  };
