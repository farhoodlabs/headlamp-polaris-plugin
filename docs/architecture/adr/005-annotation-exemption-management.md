# ADR-005: Annotation-Based Exemption Management

**Status:** Accepted
**Date:** 2026-03-05
**Deciders:** Plugin maintainers

## Context

Polaris allows exempting specific workloads from audit checks. When a workload is exempt, Polaris skips all audit checks for that resource. The exemption mechanism uses annotations on the workload: `polaris.fairwinds.com/exempt=true` for all checks, and `polaris.fairwinds.com/<check>-exempt=true` for one check.

The plugin needs to let users manage these exemptions directly from the Headlamp UI. Several approaches were considered:

1. Use Polaris's native annotation-based exemption mechanism
2. Create a separate exemption ConfigMap
3. Define a custom ExemptionPolicy CRD
4. Read-only display with kubectl instructions

**Constraints:**

- Polaris only recognizes its own annotations on workload resources
- The plugin is otherwise read-only (this would be the only write operation)
- Users need appropriate RBAC permissions to patch workload resources
- Supported workload types: Deployments, StatefulSets, DaemonSets, Jobs, CronJobs

**Requirements:**

- Allow users to toggle exemptions for workloads from the Headlamp UI
- Use a mechanism that Polaris actually respects (exemptions must take effect on next scan)
- Support all workload types that Polaris audits
- Respect Kubernetes RBAC (only authorized users can manage exemptions)

## Decision

Use **Polaris's native annotation-based exemption mechanism**. The `ExemptionManager` component patches the annotations of the workload.

**Implementation:**

- `ExemptionManager` lists the exemptions of a workload, and adds or removes them for one check or all checks
- Changes use the `patch()` method of Headlamp's Kubernetes object, which sends a merge patch. Setting an annotation to `null` deletes it
- This is the only write operation in the entire plugin
- RBAC is enforced by Kubernetes. The controls are hidden from users without `patch` permission

## Consequences

### Positive

- ✅ **Uses Polaris's own exemption mechanism** - No custom storage or translation layer needed
- ✅ **Exemptions visible in standard kubectl output** - `kubectl get deployment -o yaml` shows the annotation
- ✅ **No additional CRDs or ConfigMaps** - No custom resources to manage or clean up
- ✅ **Polaris automatically respects annotations** - Exemptions take effect on the next audit scan
- ✅ **Standard Kubernetes pattern** - Annotations are the idiomatic way to attach metadata to resources

### Negative

- ❌ **Requires write RBAC on workload resources** - Users need `patch` permission on deployments, statefulsets, etc.
  - **Mitigated by:** RBAC scoping - only users with patch permission can manage exemptions; the UI hides the controls from others
- ❌ **Annotation changes not versioned or auditable** - Beyond standard Kubernetes resource history
  - **Mitigated by:** Kubernetes audit logging captures annotation patches; resource `metadata.managedFields` tracks changes
- ❌ **GitOps tools may revert the annotation** - Flux or Argo CD restore what is in Git
  - **Mitigated by:** The dialog says so before the change
- ❌ **No visible effect until the next audit** - See ADR-002
  - **Mitigated by:** The confirmation says so

### Neutral

- The annotation keys are defined by Polaris and unlikely to change
- Exemption state is stored on the workload resource itself, so it moves with the resource if migrated

## Alternatives Considered

### Option 1: Separate Exemption ConfigMap

**Pros:**

- Centralizes all exemptions in one place
- Does not require write access to workload resources
- Easy to audit all exemptions at once

**Cons:**

- Polaris does not read exemptions from ConfigMaps - it only checks annotations
- Would require a custom reconciliation controller to sync ConfigMap entries to annotations
- Adds operational complexity

**Decision:** Rejected (Polaris does not support ConfigMap-based exemptions)

### Option 2: Custom ExemptionPolicy CRD

**Pros:**

- Dedicated resource type for exemption management
- Could support per-check exemptions, time-based exemptions, etc.
- Clean separation of concerns

**Cons:**

- Over-engineering for what is essentially an annotation toggle
- Would require a custom controller to reconcile CRDs to annotations
- Adds CRD installation as a prerequisite
- Polaris still needs the annotation, so the CRD would be an indirection layer

**Decision:** Rejected (over-engineering for annotation toggle, would require a controller)

### Option 3: Read-Only Display with kubectl Instructions

**Pros:**

- No write operations in the plugin
- No RBAC requirements beyond read access
- Simpler implementation

**Cons:**

- Poor user experience - users must switch to terminal to manage exemptions
- Defeats the purpose of a UI plugin
- Error-prone (users may mistype annotation keys)

**Decision:** Rejected (poor UX compared to in-UI toggle)

## References

- [Polaris Exemptions Documentation](https://polaris.docs.fairwinds.com/customization/exemptions/)
- [Kubernetes Annotations](https://kubernetes.io/docs/concepts/overview/working-with-objects/annotations/)
- [Plugin Implementation](../../../src/components/ExemptionManager.tsx)

## Revision History

| Date       | Author      | Change           |
| ---------- | ----------- | ---------------- |
| 2026-03-05 | Plugin Team | Initial decision |
| 2026-12-30 | Plugin Team | Exemptions per check, listing and removal |
