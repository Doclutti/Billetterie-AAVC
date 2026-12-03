import { NextResponse } from 'next/server';
import { Ratelimit } from '@upstash/ratelimit';
// Next.js 16 : le proxy s'exécute sur le runtime Node.js, l'entrée par défaut du client Redis convient.
import { Redis } from '@upstash/redis';

// Initialisation de la connexion Redis
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Limite pour le login : 5 requêtes par minute (Sliding Window pour plus de précision)
const loginRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '1 m'),
  analytics: true,
});

// Limite pour le register : 3 requêtes par heure
const registerRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(3, '1 h'),
  analytics: true,
});

// Mot de passe oublié / réinitialisation : 5 requêtes par heure
const resetRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '1 h'),
  prefix: 'rl:reset',
});

// Formulaire de contact : 5 messages par heure
const contactRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, '1 h'),
  prefix: 'rl:contact',
});

// Blocage de places : 20 requêtes par minute
const bloquerRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '1 m'),
  prefix: 'rl:bloquer',
});

export async function proxy(request) {
  const path = request.nextUrl.pathname;
  
  // IP du client. Sur Vercel, x-real-ip et x-forwarded-for sont posés par la plateforme et écrasent toute valeur
  // envoyée par le client. On préfère x-real-ip (une seule adresse), puis x-forwarded-for, puis local.
  const ip =
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    '127.0.0.1';

  let rateLimitResult;

  try {
    if (path === '/api/auth/login') {
      rateLimitResult = await loginRateLimit.limit(ip);
    }
    else if (path === '/api/auth/register') {
      rateLimitResult = await registerRateLimit.limit(ip);
    }
    else if (path === '/api/auth/forgot-password' || path === '/api/auth/reset-password') {
      rateLimitResult = await resetRateLimit.limit(ip);
    }
    else if (path === '/api/contact') {
      rateLimitResult = await contactRateLimit.limit(ip);
    }
    else if (path === '/api/places/bloquer') {
      rateLimitResult = await bloquerRateLimit.limit(ip);
    }

    // Fail closed : sur dépassement du délai, la bibliothèque renvoie « success: true » (reason: "timeout")
    // au lieu de lever une erreur. Un Redis lent ou injoignable ne doit pas désactiver la protection.
    if (rateLimitResult?.reason === 'timeout') {
      throw new Error('Délai dépassé lors de la vérification du rate limiting');
    }

    // Vérification du résultat si une limite a été appliquée
    if (rateLimitResult && !rateLimitResult.success) {
      return new NextResponse(
        JSON.stringify({ error: "Trop de tentatives. Veuillez réessayer plus tard." }),
        { 
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'X-RateLimit-Limit': rateLimitResult.limit,
            'X-RateLimit-Remaining': rateLimitResult.remaining,
            'X-RateLimit-Reset': rateLimitResult.reset,
          }
        }
      );
    }

    // Si tout va bien, ajouter les headers de rate limit pour informer le client
    const response = NextResponse.next();
    if (rateLimitResult) {
      response.headers.set('X-RateLimit-Limit', rateLimitResult.limit);
      response.headers.set('X-RateLimit-Remaining', rateLimitResult.remaining);
      response.headers.set('X-RateLimit-Reset', rateLimitResult.reset);
    }

    return response;

  } catch (error) {
    console.error('Erreur Rate Limiting Redis:', error);
    // Fail closed : si Redis est indisponible, on refuse la requête plutôt que de désactiver la protection
    return new NextResponse(
      JSON.stringify({ error: "Service temporairement indisponible. Veuillez réessayer plus tard." }),
      {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': '30',
        },
      }
    );
  }
}

// Limiter le proxy aux routes sensibles pour optimiser les performances
export const config = {
  matcher: [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/contact',
    '/api/places/bloquer',
  ],
};