import { Module, OnModuleInit } from '@nestjs/common';
import { WorkflowService } from './workflow.service';
import { WorkflowController } from './workflow.controller';

@Module({
  controllers: [WorkflowController],
  providers: [WorkflowService],
  exports: [WorkflowService],
})
export class WorkflowModule implements OnModuleInit {
  constructor(private readonly workflowService: WorkflowService) {}

  async onModuleInit() {
    await this.workflowService.seedCompraWorkflow();
  }
}
