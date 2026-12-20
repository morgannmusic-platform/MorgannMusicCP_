import Stripe from 'stripe';

// --- VÉRIFICATION DU TOKEN FIREBASE (RS256 via JWKS) ---
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const DEFAULT_FIREBASE_PROJECT_ID = "morgannmusiccp";
let jwksCache = { keys: null, until: 0 };

function base64UrlToBytes(value) {
  let s = value.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getFirebaseJwks(force = false) {
  if (!force && jwksCache.keys && Date.now() < jwksCache.until) return jwksCache.keys;
  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) throw new Error("JWKS indisponible");
  const data = await res.json();
  jwksCache = { keys: data.keys || [], until: Date.now() + 60 * 60 * 1000 };
  return jwksCache.keys;
}

/**
 * Renvoie { ok: true, uid, email } ou { ok: false, reason } pour savoir pourquoi le token est refusé.
 */
async function verifyFirebaseToken(request, env) {
  const header = request.headers.get("Authorization");
  if (!header) return { ok: false, reason: "header Authorization absent (le navigateur n'a pas envoyé le token)" };
  if (!header.startsWith("Bearer ")) return { ok: false, reason: "header Authorization mal formé" };

  try {
    const token = header.slice(7).trim();
    const parts = token.split(".");
    if (parts.length !== 3) return { ok: false, reason: "token mal formé" };

    const [encHeader, encPayload, encSignature] = parts;
    const head = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encHeader)));
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encPayload)));

    if (head.alg !== "RS256" || !head.kid) return { ok: false, reason: "algorithme du token invalide" };

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) return { ok: false, reason: "token expiré" };
    if (typeof payload.iat !== "number" || payload.iat > nowSec + 60) return { ok: false, reason: "date d'émission du token invalide (horloge ?)" };

    const projectId = String(env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
    if (payload.aud !== projectId) {
      return { ok: false, reason: `audience invalide (attendu "${projectId}", reçu "${payload.aud}")` };
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return { ok: false, reason: `émetteur invalide (reçu "${payload.iss}")` };
    }

    const uid = String(payload.sub || "").trim();
    if (!uid || uid.length > 128) return { ok: false, reason: "uid absent du token" };

    let keys = await getFirebaseJwks(false);
    let jwk = keys.find((k) => k.kid === head.kid);
    if (!jwk) {
      keys = await getFirebaseJwks(true);
      jwk = keys.find((k) => k.kid === head.kid);
    }
    if (!jwk) return { ok: false, reason: "clé publique Firebase introuvable pour ce token" };

    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      base64UrlToBytes(encSignature),
      new TextEncoder().encode(`${encHeader}.${encPayload}`)
    );
    if (!valid) return { ok: false, reason: "signature du token invalide" };

    return { ok: true, uid, email: payload.email || null };
  } catch (e) {
    return { ok: false, reason: "erreur de vérification : " + e.message };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (!env.STRIPE_SECRET_KEY) {
      return json({ error: "Configuration erreur : STRIPE_SECRET_KEY manquant" }, 500);
    }

    // --- CRÉATION DE SESSION CHECKOUT ---
    if (request.method === "POST" && url.pathname === "/") {
      try {
        const body = await request.json();
        const { amount, planName, planId, userId, userEmail, mode } = body;
        const checkoutMode = mode || 'subscription';

        const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
          httpClient: Stripe.createFetchHttpClient(),
        });

        const lineItem = {
          price_data: {
            currency: 'eur',
            product_data: { name: planName || 'Abonnement MMCP' },
            unit_amount: amount,
          },
          quantity: 1,
        };

        if (checkoutMode === 'subscription') {
          lineItem.price_data.recurring = { interval: 'month' };
        }

        const sessionConfig = {
          payment_method_types: ['card'],
          line_items: [lineItem],
          mode: checkoutMode,
          success_url: `https://mm-cp.uk/success.html?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `https://mm-cp.uk/cancel.html`,
          metadata: {
            userId: userId || '',
            planId: planId || '',
            planName: planName || ''
          },
        };

        // On réutilise d'abord le customer déjà enregistré en D1 pour CET utilisateur (uid)
        let existingCustomerId = null;
        if (userId && env.DB) {
          try {
            const row = await env.DB.prepare(
              "SELECT stripe_customer_id FROM users WHERE uid = ?"
            ).bind(userId).first();
            if (row?.stripe_customer_id) existingCustomerId = row.stripe_customer_id;
          } catch (dbErr) {
            console.error("Erreur lecture D1 (checkout):", dbErr.message);
          }
        }

        if (existingCustomerId) {
          sessionConfig.customer = existingCustomerId;
        } else if (userEmail) {
          sessionConfig.customer_email = userEmail;
          const existingCustomers = await stripe.customers.list({ email: userEmail, limit: 1 });
          if (existingCustomers.data.length > 0) {
            sessionConfig.customer = existingCustomers.data[0].id;
            delete sessionConfig.customer_email; // Évite les conflits si customer_id est fourni directement
          }
        }

        const session = await stripe.checkout.sessions.create(sessionConfig);

        return json({ url: session.url });
      } catch (e) {
        return json({ error: "Stripe error: " + e.message }, 500);
      }
    }

    // --- CRÉATION DE SESSION DU PORTAIL CLIENT (Gérer abonnement / résiliation) ---
    if (request.method === "POST" && url.pathname === "/create-portal-session") {
      try {
        // 1) Qui appelle ? On ne fait confiance qu'au token Firebase, jamais au body.
        const authUser = await verifyFirebaseToken(request, env);
        if (!authUser.ok) {
          return json({ error: `Non authentifié : ${authUser.reason}` }, 401);
        }
        if (!env.DB) {
          return json({ error: "Base de données indisponible" }, 500);
        }

        const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
          httpClient: Stripe.createFetchHttpClient(),
        });

        // 2) Le customer Stripe de CET utilisateur, d'après sa ligne D1 (uid)
        const row = await env.DB.prepare(
          "SELECT email, stripe_customer_id FROM users WHERE uid = ?"
        ).bind(authUser.uid).first();

        let targetCustomerId = row?.stripe_customer_id || null;

        // On vérifie que le customer enregistré existe toujours chez Stripe
        if (targetCustomerId) {
          try {
            const existing = await stripe.customers.retrieve(targetCustomerId);
            if (!existing || existing.deleted) targetCustomerId = null;
          } catch (e) {
            targetCustomerId = null;
          }
        }

        // 3) Repli : recherche par email, en préférant le customer qui a un abonnement actif
        if (!targetCustomerId) {
          const email = (authUser.email || row?.email || "").trim();
          if (email) {
            const candidates = await stripe.customers.list({ email, limit: 5 });
            for (const c of candidates.data) {
              const subs = await stripe.subscriptions.list({ customer: c.id, status: 'active', limit: 1 });
              if (subs.data.length > 0) {
                targetCustomerId = c.id;
                break;
              }
            }
            if (!targetCustomerId && candidates.data.length > 0) {
              targetCustomerId = candidates.data[0].id;
            }

            // On mémorise pour cet uid afin de ne plus deviner la prochaine fois
            if (targetCustomerId) {
              await env.DB.prepare(
                "UPDATE users SET stripe_customer_id = ? WHERE uid = ?"
              ).bind(targetCustomerId, authUser.uid).run();
            }
          }
        }

        // 4) Jamais de customer par défaut : sans correspondance, on refuse
        if (!targetCustomerId) {
          return json({ error: "Aucun abonnement Stripe trouvé pour ton compte." }, 404);
        }

        const portalSession = await stripe.billingPortal.sessions.create({
          customer: targetCustomerId,
          return_url: 'https://mm-cp.uk/account.html',
        });

        return json({ url: portalSession.url });
      } catch (e) {
        return json({ error: "Portal error: " + e.message }, 500);
      }
    }

    // --- VÉRIFICATION DE SESSION ET MISE À JOUR D1 ---
    if (request.method === "GET" && url.pathname === "/verify-session") {
      const sessionId = url.searchParams.get("session_id");
      if (!sessionId) {
        return json({ error: "session_id manquant" }, 400);
      }

      try {
        const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
          httpClient: Stripe.createFetchHttpClient(),
        });

        const session = await stripe.checkout.sessions.retrieve(sessionId);

        if (session.payment_status === "paid" || session.status === "complete") {
          const planId = session.metadata?.planId;
          const planName = session.metadata?.planName;
          const metaUserId = session.metadata?.userId;
          const userEmail = session.customer_email || session.customer_details?.email;
          const stripeCustomerId = session.customer; // cus_...
          const assignedPlan = planId || planName;

          if (env.DB) {
            let changes = 0;

            // Priorité à l'uid de l'utilisateur qui a payé.
            // subscription_status = 'active' : c'est ce que la page compte affiche (« Actif 🟢 »)
            if (metaUserId) {
              const res = await env.DB.prepare(
                `UPDATE users
                 SET plan_name = ?, stripe_customer_id = ?, subscription_status = 'active'
                 WHERE uid = ?`
              ).bind(assignedPlan, stripeCustomerId, metaUserId).run();
              changes = res?.meta?.changes || 0;
            }

            // Repli par email uniquement si aucun uid n'a pu être mis à jour
            if (changes === 0 && userEmail) {
              await env.DB.prepare(
                `UPDATE users
                 SET plan_name = ?, stripe_customer_id = ?, subscription_status = 'active'
                 WHERE email = ?`
              ).bind(assignedPlan, stripeCustomerId, userEmail).run();
            }

            console.log(`[D1 Success] uid=${metaUserId || '-'} email=${userEmail || '-'} : plan = ${assignedPlan}, customer = ${stripeCustomerId}, statut = active`);
          }

          return json({ success: true, planName: assignedPlan });
        } else {
          return json({ success: false, error: "Paiement non validé" }, 400);
        }
      } catch (err) {
        return json({ error: err.message }, 500);
      }
    }

    // --- WEBHOOK STRIPE (Mise à jour D1 : statut, résiliation, changement) ---
    if (request.method === "POST" && url.pathname === "/webhook") {
      const signature = request.headers.get("stripe-signature");
      if (!signature) {
        return new Response("Erreur : Header stripe-signature manquant", { status: 400, headers: corsHeaders });
      }

      const body = await request.text();
      let event;

      if (!env.STRIPE_WEBHOOK_SECRET) {
        return new Response("Erreur : STRIPE_WEBHOOK_SECRET manquant", { status: 500, headers: corsHeaders });
      }

      try {
        const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
          httpClient: Stripe.createFetchHttpClient(),
        });
        event = await stripe.webhooks.constructEventAsync(body, signature, env.STRIPE_WEBHOOK_SECRET);
      } catch (err) {
        return new Response(`Webhook Error: ${err.message}`, { status: 400, headers: corsHeaders });
      }

      if (event.type === "customer.subscription.deleted" || event.type === "customer.subscription.updated") {
        const subscription = event.data.object;
        const customerId = subscription.customer; // 'cus_...'

        try {
          if (env.DB && customerId) {
            // Statut Stripe : active, trialing, past_due, canceled, unpaid, incomplete_expired...
            const status = event.type === "customer.subscription.deleted" ? "canceled" : subscription.status;
            const isEnded = ["canceled", "unpaid", "incomplete_expired"].includes(status);

            if (isEnded) {
              // Abonnement réellement terminé : retour au plan de base
              await env.DB.prepare(
                `UPDATE users
                 SET plan_name = 'starter', subscription_status = ?
                 WHERE stripe_customer_id = ?`
              ).bind(status, customerId).run();
            } else {
              // Abonnement toujours en cours (renouvellement, résiliation programmée en fin de période, etc.) :
              // on met à jour le statut sans toucher au plan
              await env.DB.prepare(
                `UPDATE users
                 SET subscription_status = ?
                 WHERE stripe_customer_id = ?`
              ).bind(status, customerId).run();
            }

            console.log(`[D1 Webhook] customer ${customerId} : statut = ${status} (événement ${event.type})`);
          }
        } catch (dbErr) {
          console.error("Erreur Webhook D1:", dbErr.message);
        }
      }

      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    return new Response("Not Found", { status: 404, headers: corsHeaders });
  },
};