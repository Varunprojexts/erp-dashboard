import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { ProjectFormDialog } from '../project-form-dialog';
import {
  getProject,
  getProjectFinancials,
  listProjectAssignments,
  listProjectExpenses,
  listProjectMilestones,
  listProjectQuotationsInvoices,
  listProjectInventoryMovements,
} from '../queries';
import { ProjectWorkspaceTabs } from './workspace-tabs';

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) notFound();

  const [financials, assignments, expenses, milestones, commercial, inventoryMovements] = await Promise.all([
    getProjectFinancials(id),
    listProjectAssignments(id),
    listProjectExpenses(id),
    listProjectMilestones(id),
    listProjectQuotationsInvoices(id),
    listProjectInventoryMovements(id),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={project.project_name}
        description={project.project_code}
        actions={
          <>
            <StatusBadge status={project.status} />
            <ProjectFormDialog project={project} trigger={<button className="text-sm text-primary hover:underline">Edit</button>} />
          </>
        }
      />
      <ProjectWorkspaceTabs
        project={project}
        financials={financials}
        assignments={assignments}
        expenses={expenses}
        milestones={milestones}
        quotations={commercial.quotations}
        invoices={commercial.invoices}
        inventoryMovements={inventoryMovements}
      />
    </div>
  );
}
