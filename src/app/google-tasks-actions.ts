"use server";
import {googleTasksConfig} from "@/lib/google-tasks-export";
export async function googleTasksExportAvailable(){return !!googleTasksConfig();}
