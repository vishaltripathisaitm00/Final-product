"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Cpu, Globe, Lock, Zap } from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useModels, useModelEndpoints } from "@/lib/api";

export default function ModelsPage() {
  const models = useModels();
  const endpoints = useModelEndpoints();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Model Router"
        description="The intelligence layer. Local-first inference, privacy-tiered routing."
        icon={Cpu}
      />

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="models">
          <TabsList>
            <TabsTrigger value="models">
              Models {models.data && <Badge variant="secondary" className="ml-1.5 h-4 text-[10px]">{models.data.models.length}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="endpoints">
              Endpoints {endpoints.data && <Badge variant="secondary" className="ml-1.5 h-4 text-[10px]">{endpoints.data.endpoints.length}</Badge>}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="models" className="mt-4">
            {models.isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-32" />
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(models.data?.models ?? []).map((m, i) => (
                  <motion.div
                    key={m.model_name + i}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04 }}
                  >
                    <Card className="lift card-premium">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <CardTitle className="text-sm truncate">
                              {m.display_name ?? m.model_name}
                            </CardTitle>
                            <p className="text-[11px] text-muted-foreground font-mono mt-0.5 truncate">
                              {m.model_name}
                            </p>
                          </div>
                          <div className="size-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                            <Cpu className="size-4" />
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <div className="flex items-center gap-2 flex-wrap">
                          {m.supports_tools && (
                            <Badge variant="outline" className="text-[10px]">
                              <Zap className="size-2.5 mr-1" />
                              Tool use
                            </Badge>
                          )}
                          {m.context_window && (
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {(m.context_window / 1024).toFixed(0)}K ctx
                            </Badge>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="endpoints" className="mt-4">
            {endpoints.isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28" />
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {(endpoints.data?.endpoints ?? []).map((e, i) => {
                  const privColor =
                    e.privacy_level === "private" || e.privacy_level === "local"
                      ? "var(--success)"
                      : e.privacy_level === "internal"
                      ? "var(--info)"
                      : "var(--warning)";
                  return (
                    <motion.div
                      key={e.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                    >
                      <Card className="lift">
                        <CardContent className="py-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold truncate">{e.name}</p>
                              <p className="text-[11px] text-muted-foreground font-mono mt-1 truncate">
                                {e.endpoint_url}
                              </p>
                            </div>
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                              style={{ borderColor: privColor, color: privColor }}
                            >
                              <Lock className="size-2.5 mr-1" />
                              {e.privacy_level}
                            </Badge>
                          </div>
                          <div className="mt-2.5 flex items-center gap-2">
                            <Globe className="size-3 text-muted-foreground" />
                            <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
                              {e.provider_type}
                            </span>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
