import { createServerFn } from "@tanstack/react-start";
import { AUTH_DISPLAY_CACHE_TTL_SECONDS, cached } from "@/lib/cache.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { serverFunctionAuth } from "@/integrations/supabase/server-function-auth";
import { z } from "zod";
import { getAssignedRoleLevel, getAssignedRoleLabel } from "@/lib/role-presentation";
import { isAllowedProfileAvatarValue } from "@/lib/profile-avatar";
import { resolveProfileAvatarUrl } from "@/lib/profile-avatar.server";

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([serverFunctionAuth, requireSupabaseAuth])
  .handler(async ({ context }) =>
    // Display data only: every request still checks the token, active status and
    // roles in authenticateRequest, so a cached entry never grants access.
    cached(
      {
        tenantId: context.tenantId,
        userId: context.userId,
        name: "auth:my-profile",
        ttlSeconds: AUTH_DISPLAY_CACHE_TTL_SECONDS,
      },
      async () => {
        const { supabase, userId, claims } = context;
        const { data: profile, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, phone, avatar_url, tenant_id, is_active")
          .eq("id", userId)
          .maybeSingle();
        if (error) throw new Error("Unable to load the authenticated profile.");
        if (!profile?.is_active) throw new Error("Account is inactive or unavailable");

        const [{ data: rolesData, error: rolesErr }, { data: platform, error: platformError }] =
          await Promise.all([
            supabase.from("user_roles").select("role").eq("user_id", userId),
            supabase.from("platform_admins").select("role").eq("user_id", userId).maybeSingle(),
          ]);

        if (rolesErr) throw new Error("Unable to load assigned roles.");
        if (platformError) throw new Error("Unable to load platform membership.");

        const userEmail =
          profile.email || context.user?.email || (claims.email as string | undefined) || null;

        const userFullName =
          profile.full_name ||
          (context.user?.user_metadata?.full_name as string | undefined) ||
          (context.user?.user_metadata?.name as string | undefined) ||
          (userEmail
            ? userEmail
                .split("@")[0]
                .replace(/[._-]/g, " ")
                .replace(/\b\w/g, (c) => c.toUpperCase())
            : "User");

        const storedAvatarUrl =
          profile.avatar_url ||
          (context.user?.user_metadata?.avatar_url as string | undefined) ||
          (context.user?.user_metadata?.picture as string | undefined) ||
          null;
        const userAvatarUrl = await resolveProfileAvatarUrl(supabase, storedAvatarUrl);

        const userPhone =
          profile.phone ||
          context.user?.phone ||
          (context.user?.user_metadata?.phone as string | undefined) ||
          null;

        const roles = (rolesData ?? []).map((row) => row.role);
        const platformRole = platform?.role ?? null;
        const resolvedLevel = getAssignedRoleLevel(roles, platformRole);

        return {
          profile: {
            id: profile.id,
            full_name: userFullName,
            email: userEmail,
            phone: userPhone,
            avatar_url: userAvatarUrl,
          },
          roles,
          email: userEmail,
          userId,
          tenantId: profile.tenant_id,
          platformRole,
          isPlatformStaff: platformRole !== null,
          level: resolvedLevel,
          roleTitle: getAssignedRoleLabel(roles, platformRole),
        };
      },
    ),
  );

const UpdateProfileSchema = z
  .object({
    full_name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    avatar_url: z
      .string()
      .trim()
      .max(500)
      .refine(isAllowedProfileAvatarValue, "Use an HTTPS image URL or an uploaded profile photo.")
      .nullable()
      .optional(),
  })
  .strict();

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([serverFunctionAuth, requireSupabaseAuth])
  .validator((input: unknown) => UpdateProfileSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;
    const { data: updated, error } = await supabase
      .from("profiles")
      .update({
        ...(data.full_name !== undefined ? { full_name: data.full_name } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.avatar_url !== undefined ? { avatar_url: data.avatar_url } : {}),
      })
      .eq("id", userId)
      .select("id, full_name, email, phone, avatar_url")
      .maybeSingle();
    if (error) throw new Error(error.message);

    const { writeAudit } = await import("@/lib/audit.server");
    await writeAudit({
      actorId: userId,
      actorEmail: (claims.email as string | undefined) ?? null,
      action: "profile.updated",
      entityType: "profile",
      entityId: userId,
      metadata: { fields: Object.keys(data) },
    });

    return updated;
  });
