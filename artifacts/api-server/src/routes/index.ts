import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import employeesRouter from "./employees";
import tasksRouter from "./tasks";
import reportsRouter from "./reports";
import settingsRouter from "./settings";
import dashboardRouter from "./dashboard";
import auditRouter from "./audit";
import taskDeletionRequestsRouter from "./task-deletion-requests";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use("/users", usersRouter);
router.use("/employees", employeesRouter);
router.use(tasksRouter);
router.use(taskDeletionRequestsRouter);
router.use("/reports", reportsRouter);
router.use("/settings", settingsRouter);
router.use("/dashboard", dashboardRouter);
router.use("/audit", auditRouter);

export default router;
