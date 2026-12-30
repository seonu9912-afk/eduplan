export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      staff_appointments: {
        Row: import("./staffing").StaffAppointment;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      staffing_scenarios: {
        Row: {
          id: string;
          workspace_id: string;
          academic_year_id: string;
          name: string;
          document: Json;
          created_at: string;
          created_by: string;
        };
        Insert: {
          workspace_id: string;
          academic_year_id: string;
          name: string;
          document: Json;
          created_by: string;
        };
        Update: never;
        Relationships: [];
      };
      timetable_publications: {
        Row: {
          id: string;
          workspace_id: string;
          academic_year_id: string;
          source_version: number;
          document: Json;
          published_at: string;
          published_by: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      school_tasks: {
        Row: import("./school-tasks").SchoolTask;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      school_task_groups: {
        Row: { id: string; workspace_id: string; user_id: string; name: string; members: string[] }
        Insert: { workspace_id: string; name: string; members: string[] }
        Update: { name: string; members: string[] }
        Relationships: []
      }
      school_task_flags: {
        Row: { workspace_id: string; user_id: string; task_id: string }
        Insert: { workspace_id: string; user_id?: string; task_id: string }
        Update: never
        Relationships: []
      }
      school_task_lists: {
        Row: import("./school-tasks").SchoolTaskList;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      school_menu_groups: {
        Row: import("./school-menu").SchoolMenuGroupRecord;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      school_menu_items: {
        Row: import("./school-menu").SchoolMenuItemRecord;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      user_menu_links: {
        Row: import("./school-menu").UserMenuLinkRecord;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      user_workspace_preferences: {
        Row: import("./personal-workspace").UserWorkspacePreferencesRecord;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      user_workspace_favorites: {
        Row: import("./personal-workspace").UserWorkspaceFavoriteRecord;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      school_task_recipients: {
        Row: import("./school-tasks").TaskRecipient;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      operation_notifications: {
        Row: import("./staffing").OperationNotification;
        Insert: never;
        Update: { read_at: string };
        Relationships: [];
      };
      calendar_item_history: {
        Row: {
          id: number;
          workspace_id: string;
          academic_year_id: string;
          item_key: string;
          before_value: Json | null;
          after_value: Json | null;
          actor_id: string;
          created_at: string;
          operation: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      academic_years: {
        Row: {
          id: string;
          school_id: string | null;
          version: number;
          workspace_id: string;
          year: number;
        };
        Insert: {
          id?: string;
          school_id?: string | null;
          version?: number;
          workspace_id: string;
          year: number;
        };
        Update: {
          id?: string;
          school_id?: string | null;
          version?: number;
          workspace_id?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: "academic_years_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "academic_years_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      national_achievement_standards: {
        Row: {id:string; curriculum_version:string; school_type:string; subject:string; grade_band:string; area:string; code:string; content:string; notice:string; annex:number; printed_page:number; pdf_page:number; source_sha256:string; source_url:string; created_at:string};
        Insert: never;
        Update: never;
        Relationships: [];
      };
      national_achievement_level_sources: {
        Row: {source_sha256:string; curriculum_version:string; school_type:string; subject:string; title:string; review_status:string; payload:Json; created_at:string};
        Insert: never;
        Update: never;
        Relationships: [];
      };
      achievement_standards: {
        Row: {
          code: string;
          content: string;
          created_at: string;
          created_by: string | null;
          curriculum_version: string;
          grade_band: string;
          id: string;
          school_type: string;
          source: string;
          subject: string;
          workspace_id: string;
        };
        Insert: {
          code: string;
          content: string;
          created_at?: string;
          created_by?: string | null;
          curriculum_version: string;
          grade_band: string;
          id?: string;
          school_type: string;
          source?: string;
          subject: string;
          workspace_id: string;
        };
        Update: {
          code?: string;
          content?: string;
          created_at?: string;
          created_by?: string | null;
          curriculum_version?: string;
          grade_band?: string;
          id?: string;
          school_type?: string;
          source?: string;
          subject?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "achievement_standards_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_log: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          id: number;
          label: string;
          workspace_id: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          label: string;
          workspace_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          id?: never;
          label?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activity_log_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      annual_academic_plans: {
        Row: {
          academic_year_id: string;
          document: Json;
          calendar_confirmation?: Json;
          history: Json;
          updated_at: string;
          updated_by?: string | null;
          version: number;
          workspace_id: string;
        };
        Insert: {
          academic_year_id: string;
          document: Json;
          calendar_confirmation?: Json;
          history?: Json;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id: string;
        };
        Update: {
          academic_year_id?: string;
          document?: Json;
          calendar_confirmation?: Json;
          history?: Json;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "annual_academic_plans_workspace_id_academic_year_id_fkey";
            columns: ["workspace_id", "academic_year_id"];
            isOneToOne: false;
            referencedRelation: "academic_years";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "annual_academic_plans_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      classes: {
        Row: {
          academic_year_id: string;
          class_number: number;
          grade: number;
          id: string;
          school_id: string | null;
          workspace_id: string;
        };
        Insert: {
          academic_year_id: string;
          class_number: number;
          grade: number;
          id?: string;
          school_id?: string | null;
          workspace_id: string;
        };
        Update: {
          academic_year_id?: string;
          class_number?: number;
          grade?: number;
          id?: string;
          school_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "classes_academic_year_id_workspace_id_fkey";
            columns: ["academic_year_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "academic_years";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "classes_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
        ];
      };
      curriculum_import_batches: {
        Row: {
          id: string;
          workspace_id: string;
          source_year: number;
          source_kind: string;
          source_rows: Json;
          imported_by: string;
          imported_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_annual_excel_sheets: {
        Row: {
          workspace_id: string;
          academic_year: number;
          edits: Json;
          custom_rows: Json;
          version: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_operating_sheets: {
        Row: {
          workspace_id: string;
          academic_year: number;
          document: Json;
          version: number;
          status: string;
          updated_at: string;
          updated_by: string | null;
          confirmed_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_operating_history: {
        Row: {
          id: number;
          workspace_id: string;
          academic_year: number;
          version: number;
          document: Json;
          status: string;
          saved_at: string;
          saved_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_design_documents: {
        Row: {
          plan_id: string;
          workspace_id: string;
          document: Json;
          version: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_design_locks: {
        Row: {
          plan_id: string;
          workspace_id: string;
          editor_id: string;
          expires_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_design_snapshots: {
        Row: {
          id: string;
          plan_id: string;
          workspace_id: string;
          version: number;
          document: Json;
          hours: Json;
          confirmed_at: string;
          confirmed_by: string;
          starts_on: string | null;
          change_note: string;
          subject_names: Json;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_design_revisions: {
        Row: {
          id: number;
          plan_id: string;
          workspace_id: string;
          version: number;
          document: Json;
          saved_at: string;
          saved_by: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      curriculum_hours: {
        Row: {
          grade: number;
          hours: number;
          plan_id: string;
          school_id: string | null;
          semester: number;
          subject_id: string;
          workspace_id: string;
        };
        Insert: {
          grade: number;
          hours: number;
          plan_id: string;
          school_id?: string | null;
          semester: number;
          subject_id: string;
          workspace_id: string;
        };
        Update: {
          grade?: number;
          hours?: number;
          plan_id?: string;
          school_id?: string | null;
          semester?: number;
          subject_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "curriculum_hours_plan_id_workspace_id_fkey";
            columns: ["plan_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "curriculum_plans";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "curriculum_hours_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "curriculum_hours_subject_id_workspace_id_fkey";
            columns: ["subject_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      curriculum_plans: {
        Row: {
          cohort_year: number;
          id: string;
          school_id: string | null;
          source: string;
          unit: string;
          updated_at: string;
          version: number;
          workspace_id: string;
        };
        Insert: {
          cohort_year: number;
          id?: string;
          school_id?: string | null;
          source?: string;
          unit?: string;
          updated_at?: string;
          version?: number;
          workspace_id: string;
        };
        Update: {
          cohort_year?: number;
          id?: string;
          school_id?: string | null;
          source?: string;
          unit?: string;
          updated_at?: string;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "curriculum_plans_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "curriculum_plans_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      events: {
        Row: {
          target_class_ids?: string[];
          academic_year_id: string;
          activity_area: string;
          created_by: string;
          department: string;
          description: string;
          end_date: string;
          event_type: string;
          id: string;
          resources?: Json;
          school_id: string | null;
          start_date: string;
          target_grades: number[];
          title: string;
          updated_at: string;
          version: number;
          workspace_id: string;
        };
        Insert: {
          target_class_ids?: string[];
          academic_year_id: string;
          activity_area?: string;
          created_by?: string;
          department?: string;
          description?: string;
          end_date: string;
          event_type: string;
          id?: string;
          resources?: Json;
          school_id?: string | null;
          start_date: string;
          target_grades?: number[];
          title: string;
          updated_at?: string;
          version?: number;
          workspace_id: string;
        };
        Update: {
          target_class_ids?: string[];
          academic_year_id?: string;
          activity_area?: string;
          created_by?: string;
          department?: string;
          description?: string;
          end_date?: string;
          event_type?: string;
          id?: string;
          resources?: Json;
          school_id?: string | null;
          start_date?: string;
          target_grades?: number[];
          title?: string;
          updated_at?: string;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_academic_year_id_workspace_id_fkey";
            columns: ["academic_year_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "academic_years";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "events_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          created_by: string;
          email: string;
          expires_at: string;
          id: string;
          revoked_at: string | null;
          role: string;
          token_hash: string;
          workspace_id: string;
        };
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          created_by: string;
          email: string;
          expires_at?: string;
          id?: string;
          revoked_at?: string | null;
          role: string;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          created_by?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          revoked_at?: string | null;
          role?: string;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invitations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          default_workspace_id: string | null;
          display_name: string;
          id: string;
        };
        Insert: {
          default_workspace_id?: string | null;
          display_name?: string;
          id: string;
        };
        Update: {
          default_workspace_id?: string | null;
          display_name?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_default_workspace_id_fkey";
            columns: ["default_workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      school_links: {
        Row: {
          id: string;
          workspace_id: string;
          name: string;
          url: string;
          category: string;
          icon: string;
          position: number;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          name: string;
          url: string;
          category: string;
          icon: string;
          position?: number;
        };
        Update: {
          name?: string;
          url?: string;
          category?: string;
          icon?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: "school_links_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
        ];
      };
      schools: {
        Row: {
          regional_links_seeded?: boolean;
          neis_office_code: string | null;
          neis_school_code: string | null;
          road_address: string | null;
          homepage_url: string | null;
          foundation_day: string | null;
          weather_nx: number | null;
          weather_ny: number | null;
          weather_location_address: string | null;
          weather_location_mode: string | null;
          id: string;
          region: string;
          school_type: string;
        };
        Insert: {
          neis_office_code?: string | null;
          neis_school_code?: string | null;
          road_address?: string | null;
          homepage_url?: string | null;
          foundation_day?: string | null;
          weather_nx?: number | null;
          weather_ny?: number | null;
          weather_location_address?: string | null;
          weather_location_mode?: string | null;
          id: string;
          region?: string;
          school_type?: string;
        };
        Update: {
          neis_office_code?: string | null;
          neis_school_code?: string | null;
          road_address?: string | null;
          homepage_url?: string | null;
          foundation_day?: string | null;
          weather_nx?: number | null;
          weather_ny?: number | null;
          weather_location_address?: string | null;
          weather_location_mode?: string | null;
          id?: string;
          region?: string;
          school_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schools_id_fkey";
            columns: ["id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      semesters: {
        Row: {
          academic_year_id: string;
          end_date: string;
          id: string;
          number: number;
          school_id: string | null;
          start_date: string;
          workspace_id: string;
        };
        Insert: {
          academic_year_id: string;
          end_date: string;
          id?: string;
          number: number;
          school_id?: string | null;
          start_date: string;
          workspace_id: string;
        };
        Update: {
          academic_year_id?: string;
          end_date?: string;
          id?: string;
          number?: number;
          school_id?: string | null;
          start_date?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "semesters_academic_year_id_workspace_id_fkey";
            columns: ["academic_year_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "academic_years";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "semesters_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
        ];
      };
      subject_groups: {
        Row: {
          id: string;
          name: string;
          school_id: string | null;
          workspace_id: string;
        };
        Insert: {
          id?: string;
          name: string;
          school_id?: string | null;
          workspace_id: string;
        };
        Update: {
          id?: string;
          name?: string;
          school_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subject_groups_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subject_groups_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      subjects: {
        Row: {
          curriculum_position?: number | null;
          group_id: string;
          id: string;
          name: string;
          school_id: string | null;
          workspace_id: string;
        };
        Insert: {
          curriculum_position?: number | null;
          group_id: string;
          id?: string;
          name: string;
          school_id?: string | null;
          workspace_id: string;
        };
        Update: {
          curriculum_position?: number | null;
          group_id?: string;
          id?: string;
          name?: string;
          school_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subjects_group_id_workspace_id_fkey";
            columns: ["group_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "subject_groups";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "subjects_school_id_fkey";
            columns: ["school_id"];
            isOneToOne: false;
            referencedRelation: "schools";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subjects_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      teaching_course_editors: {
        Row: { course_id: string; workspace_id: string; user_id: string };
        Insert: { course_id: string; workspace_id: string; user_id: string };
        Update: { course_id?: string; workspace_id?: string; user_id?: string };
        Relationships: [
          {
            foreignKeyName: "teaching_course_editors_course_id_workspace_id_fkey";
            columns: ["course_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "teaching_courses";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "teaching_course_editors_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      teaching_course_classes: {
        Row: {
          academic_year_id: string;
          class_id: string;
          course_id: string;
          grade: number;
          workspace_id: string;
        };
        Insert: {
          academic_year_id: string;
          class_id: string;
          course_id: string;
          grade: number;
          workspace_id: string;
        };
        Update: {
          academic_year_id?: string;
          class_id?: string;
          course_id?: string;
          grade?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "teaching_course_classes_class_id_workspace_id_academic_yea_fkey";
            columns: ["class_id", "workspace_id", "academic_year_id", "grade"];
            isOneToOne: false;
            referencedRelation: "classes";
            referencedColumns: [
              "id",
              "workspace_id",
              "academic_year_id",
              "grade",
            ];
          },
          {
            foreignKeyName: "teaching_course_classes_course_id_workspace_id_academic_ye_fkey";
            columns: ["course_id", "workspace_id", "academic_year_id", "grade"];
            isOneToOne: false;
            referencedRelation: "teaching_courses";
            referencedColumns: [
              "id",
              "workspace_id",
              "academic_year_id",
              "grade",
            ];
          },
        ];
      };
      teaching_courses: {
        Row: {
          academic_year_id: string;
          archived: boolean;
          expected_hours: number | null;
          grade: number;
          id: string;
          manual_hours: number | null;
          owner_id: string | null;
          reference_snapshot: Json;
          semester: number;
          plan_scope?: "grade" | "separate" | "legacy";
          subject_id: string | null;
          subject_name: string;
          teacher_name: string;
          teacher_id?: string | null;
          link_reason?: string;
          updated_at: string;
          version: number;
          visibility: string;
          workspace_id: string;
        };
        Insert: {
          academic_year_id: string;
          archived?: boolean;
          expected_hours?: number | null;
          grade: number;
          id?: string;
          manual_hours?: number | null;
          owner_id?: string | null;
          reference_snapshot: Json;
          semester: number;
          plan_scope?: "grade" | "separate" | "legacy";
          subject_id?: string | null;
          subject_name: string;
          teacher_name: string;
          teacher_id?: string | null;
          link_reason?: string;
          updated_at?: string;
          version?: number;
          visibility?: string;
          workspace_id: string;
        };
        Update: {
          academic_year_id?: string;
          archived?: boolean;
          expected_hours?: number | null;
          grade?: number;
          id?: string;
          manual_hours?: number | null;
          owner_id?: string | null;
          reference_snapshot?: Json;
          semester?: number;
          plan_scope?: "grade" | "separate" | "legacy";
          subject_id?: string | null;
          subject_name?: string;
          teacher_name?: string;
          updated_at?: string;
          version?: number;
          visibility?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "teaching_courses_academic_year_id_workspace_id_fkey";
            columns: ["academic_year_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "academic_years";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "teaching_courses_subject_id_workspace_id_fkey";
            columns: ["subject_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "subjects";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "teaching_courses_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      teaching_plan_versions: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_name: string;
          course_id: string;
          course_snapshot: Json;
          created_at: string;
          starts_on: string | null;
          change_note: string;
          document: Json;
          version: number;
          workspace_id: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_name: string;
          course_id: string;
          course_snapshot: Json;
          created_at?: string;
          document: Json;
          version: number;
          workspace_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_name?: string;
          course_id?: string;
          course_snapshot?: Json;
          created_at?: string;
          document?: Json;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "teaching_plan_versions_course_id_workspace_id_fkey";
            columns: ["course_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "teaching_courses";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      teaching_plans: {
        Row: {
          academic_year_id: string;
          course_id: string;
          document: Json;
          workspace_id: string;
        };
        Insert: {
          academic_year_id: string;
          course_id: string;
          document: Json;
          workspace_id: string;
        };
        Update: {
          academic_year_id?: string;
          course_id?: string;
          document?: Json;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "teaching_plans_course_id_workspace_id_academic_year_id_fkey";
            columns: ["course_id", "workspace_id", "academic_year_id"];
            isOneToOne: false;
            referencedRelation: "teaching_courses";
            referencedColumns: ["id", "workspace_id", "academic_year_id"];
          },
        ];
      };
      teaching_standard_links: {
        Row: {
          course_id: string;
          entry_id: string;
          kind: string;
          standard_id: string;
          workspace_id: string;
        };
        Insert: {
          course_id: string;
          entry_id: string;
          kind: string;
          standard_id: string;
          workspace_id: string;
        };
        Update: {
          course_id?: string;
          entry_id?: string;
          kind?: string;
          standard_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "teaching_standard_links_course_id_workspace_id_fkey";
            columns: ["course_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "teaching_courses";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "teaching_standard_links_standard_id_workspace_id_fkey";
            columns: ["standard_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "achievement_standards";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      timetable_documents: {
        Row: {
          academic_year_id: string;
          workspace_id: string;
          document: Json;
          version: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "timetable_documents_year_workspace_fk";
            columns: ["workspace_id", "academic_year_id"];
            isOneToOne: true;
            referencedRelation: "academic_years";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          joined_at: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        Insert: {
          joined_at?: string;
          role: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          joined_at?: string;
          role?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      school_plan_publications: {
        Row: {
          id: string;
          workspace_id: string;
          academic_year_id: string;
          domain: "calendar" | "plans";
          source_version: number;
          starts_on: string;
          published_at: string;
          published_by: string | null;
          change_note: string;
          payload: Json;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      workspaces: {
        Row: {
          hidden_menus?: string[];
          created_at: string;
          id: string;
          kind: string;
          name: string;
          owner_id: string;
          school_type: string;
        };
        Insert: {
          hidden_menus?: string[];
          created_at?: string;
          id?: string;
          kind: string;
          name: string;
          owner_id: string;
          school_type?: string;
        };
        Update: {
          hidden_menus?: string[];
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          owner_id?: string;
          school_type?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      list_daily_operation_batches: { Args: { target: string; year_id: string }; Returns: Json };
      commit_daily_operation_batch: { Args: { target: string; year_id: string; batch_id: string; version_no: number; publication: string; expected_stamp: string; after_days: Json }; Returns: undefined };
      restore_daily_operation_batch: { Args: { target: string; year_id: string; batch_id: string; expected_stamp: string }; Returns: undefined };
      list_daily_operation_drafts: { Args: { target: string; year_id: string }; Returns: Json };
      daily_case_registry: { Args: { target:string; year_id:string; expected_version?:number; next_cases?:Json }; Returns:Json };
      save_daily_operation_draft: { Args: { target: string; year_id: string; draft_id: string; expected_version: number; next_payload: Json }; Returns: Json };
      shared_work_year: { Args: {target:string;year_id:string}; Returns: Json };
      write_shared_work: { Args: {target:string;year_id:string;request_key:string;command:Json}; Returns: undefined };
      calendar_feed_manage: { Args: { target: string; year_id: string; op: string; hash_value: string; calendar: boolean; plans: boolean }; Returns: Json };
      calendar_feed_read: { Args: { token: string }; Returns: Json };
      school_task_audience: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_school_task: {
        Args: { target: string; year_id: string; task: string; expected_version: number; input: Json };
        Returns: string;
      };
      change_school_task: {
        Args: { target: string; task: string; expected_version: number; command: string; input: Json };
        Returns: undefined;
      };
      save_school_task_list: {
        Args: { target: string; list_id: string; input: Json };
        Returns: string;
      };
      delete_school_task_list: {
        Args: { target: string; list_id: string };
        Returns: undefined;
      };
      reorder_school_task_lists: {
        Args: { target: string; ordered_ids: string[] };
        Returns: undefined;
      };
      cleanup_my_expired_personal_tasks: {
        Args: { target: string; retention_days?: number };
        Returns: number;
      };
      save_school_menu_config: {
        Args: { target: string; payload: Json };
        Returns: Json;
      };
      reset_school_menu_config: {
        Args: { target: string };
        Returns: Json;
      };
      save_user_menu_link: {
        Args: {
          target: string;
          link_id: string | null;
          p_group_id: string | null;
          p_label: string;
          p_url: string;
        };
        Returns: string;
      };
      delete_user_menu_link: {
        Args: { target: string; link_id: string };
        Returns: boolean;
      };
      reorder_user_menu_links: {
        Args: { target: string; p_group_id: string | null; ordered_ids: string[] };
        Returns: boolean;
      };
      save_personal_workspace_settings: {
        Args: {
          target: string;
          p_subject: string;
          p_department: string;
          p_favorites: Json;
        };
        Returns: Json;
      };
      ensure_school_year: { Args: { target: string; school_year: number }; Returns: string };
      personal_archive: { Args: never; Returns: Json };
      has_personal_archive: { Args: never; Returns: boolean };
      publish_school_plan: {
        Args: { target: string; year_id: string; plan_domain: string; expected_version: number; effective_date: string; note: string };
        Returns: string;
      };
      school_curriculum_publications: { Args: { target: string }; Returns: Json };
      publish_curriculum_from: {
        Args: { target_plan: string; expected_plan_version: number; expected_doc_version: number; effective_date: string; note: string };
        Returns: Json;
      };
      publish_teaching_from: {
        Args: { target_course: string; expected_version: number; payload: Json; effective_date: string; note: string };
        Returns: number;
      };
      school_teaching_publications: { Args: { target: string; year_id: string }; Returns: Json };
      operation_push_notice: {
        Args: { subscription: string; notification: string };
        Returns: Json;
      };
      disconnect_push_device: {
        Args: { device: string | null; endpoint_value?: string | null };
        Returns: undefined;
      };
      detach_previous_push_account: {
        Args: { payload: Json };
        Returns: undefined;
      };
      push_public_settings: { Args: Record<string, never>; Returns: Json };
      lesson_push_status: { Args: { target: string }; Returns: Json };
      save_lesson_push: {
        Args: {
          target: string;
          payload: Json;
          active: boolean;
          lead_minutes: number;
        };
        Returns: string;
      };
      planning_access: { Args: { target: string }; Returns: Json };
      planning_completion_data: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      planning_source_stamp: {
        Args: { target: string; year_id: string };
        Returns: string;
      };
      assessment_calendar: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_activity_request: {
        Args: {
          target: string;
          year_id: string;
          request: string | null;
          expected: number;
          payload: Json;
        };
        Returns: string;
      };
      review_activity_request: {
        Args: {
          target: string;
          request: string;
          expected: number;
          decision: string;
          note: string;
          source_stamp: string;
          area: string;
        };
        Returns: string | null;
      };
      save_lesson_records: {
        Args: {
          target: string;
          year_id: string;
          source_stamp: string;
          entries: Json;
        };
        Returns: number;
      };
      lesson_records_data: {
        Args: {
          target: string;
          year_id: string;
          first_date: string;
          last_date: string;
        };
        Returns: Json;
      };
      save_planning_permission: {
        Args: {
          target: string;
          member: string;
          area: string;
          allowed: boolean;
          expected: number;
        };
        Returns: undefined;
      };
      read_curriculum_design: { Args: { target_plan: string }; Returns: Json };
      workspace_curriculum_documents: {
        Args: { target: string };
        Returns: Json;
      };
      publish_timetable_from: {
        Args: {
          target: string;
          year_id: string;
          expected_version: number;
          effective_date: string;
        };
        Returns: Json;
      };
      save_timetable_operation_days: {
        Args: { target: string; year_id: string; publication: string; expected_stamp: string; days: Json };
        Returns: undefined;
      };
      effective_timetables: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      academic_days_document: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      planning_resources: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      read_timetable_document: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_school_room: {
        Args: { target: string; room_id: string | null; room_name: string };
        Returns: string;
      };
      save_bell_schedule: {
        Args: {
          target: string;
          label: string;
          schedule_kind: string;
          rows: Json;
        };
        Returns: string;
      };
      apply_bell_schedule: {
        Args: {
          target: string;
          year_id: string;
          schedule: string;
          first_date: string;
          last_date: string;
          note: string;
        };
        Returns: string;
      };
      remove_bell_application: {
        Args: { target: string; application: string };
        Returns: undefined;
      };
      staff_directory: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      edit_roster: {
        Args: { target:string; year_id:string; entries:Json };
        Returns: Json;
      };
      my_school_options: {
        Args: Record<PropertyKey, never>;
        Returns: {school_id:string; school_name:string; region:string}[];
      };
      link_my_school: { Args:{target:string}; Returns:string };
      transfer_school_owner: { Args:{target:string; successor:string}; Returns:undefined };
      manage_duty_revision: {
        Args: { target:string; expected:number; entries:Json; apply_on:string|null; cancel_booking:boolean };
        Returns: Json;
      };
      duty_book: {
        Args: { target:string; expected:number; entries:Json; apply_on:string|null };
        Returns: Json;
      };
      save_staff_appointment: {
        Args: {
          target: string;
          year_id: string;
          appointment_id: string;
          expected_version: number;
          payload: Json;
        };
        Returns: Json;
      };
      publish_timetable: {
        Args: { target: string; year_id: string; expected_version: number };
        Returns: Json;
      };
      reorder_curriculum_subjects_v4: {
        Args: { p_workspace: string; p_group: string; p_order: string[] };
        Returns: number;
      };
      save_curriculum_operating_v4: {
        Args: {
          p_workspace: string;
          p_year: number;
          p_expected_version: number;
          p_document: Json;
          p_action?: string;
        };
        Returns: Json;
      };
      save_curriculum_annual_excel_sheet: {
        Args: {
          target: string;
          target_year: number;
          expected_version: number;
          next_edits: Json;
        };
        Returns: Json;
      };
      save_curriculum_annual_excel_sheet_v2: {
        Args: {
          target: string;
          target_year: number;
          expected_version: number;
          next_edits: Json;
          next_custom_rows: Json;
        };
        Returns: Json;
      };
      curriculum_excel_apply: {
        Args: {
          target: string;
          source_year: number;
          source_kind: string;
          entries: Json;
        };
        Returns: Json;
      };
      curriculum_design_acquire: {
        Args: { target_plan: string; take_over?: boolean };
        Returns: Json;
      };
      curriculum_design_release: {
        Args: { target_plan: string };
        Returns: void;
      };
      set_curriculum_closed: {
        Args: { target_plan: string; expected_plan_version: number; expected_doc_version: number; close_plan: boolean };
        Returns: number;
      };
      curriculum_design_save: {
        Args: {
          target_plan: string;
          expected_plan_version: number;
          expected_doc_version: number;
          next_document: Json;
        };
        Returns: Json;
      };
      curriculum_design_save_atomic: {
        Args: {
          target_plan: string;
          expected_plan_version: number;
          expected_doc_version: number;
          next_document: Json;
          new_entries?: Json;
        };
        Returns: Json;
      };
      curriculum_design_confirm: {
        Args: { target_plan: string };
        Returns: Json;
      };
      curriculum_design_confirm_version: {
        Args: {
          target_plan: string;
          expected_plan_version: number;
          expected_doc_version: number;
        };
        Returns: Json;
      };
      save_timetable_document_v2: Database["public"]["Functions"]["save_timetable_document"];
      save_timetable_document: {
        Args: {
          target: string;
          year_id: string;
          expected_version: number;
          next_document: Json;
        };
        Returns: Json;
      };
      current_personal_assignment: {
        Args: { target: string };
        Returns: Json;
      };
      save_calendar_changes: {
        Args: {
          target: string;
          year_id: string;
          changes: Json;
          initial_document: Json;
          operation?: string;
        };
        Returns: Json;
      };
      accept_invitation: { Args: { token: string }; Returns: string };
      archive_teaching_course: {
        Args: {
          archived_value: boolean;
          expected_version: number;
          target_course: string;
        };
        Returns: number;
      };
      create_curriculum_draft: {
        Args: {
          cohort: number;
          draft_rows: Json;
          draft_source: string;
          draft_unit: string;
          target: string;
        };
        Returns: string;
      };
      create_invitation: {
        Args: { member_role: string; recipient: string; target: string };
        Returns: Json;
      };
      create_school: {
        Args: {
          school_name: string;
          school_region: string;
          school_type?: string;
        };
        Returns: string;
      };
      delete_subject: {
        Args: { expected_plans: Json; target: string; target_subject: string };
        Returns: undefined;
      };
      list_members: {
        Args: { target: string };
        Returns: {
          display_name: string;
          email: string;
          role: string;
          user_id: string;
        }[];
      };
      manage_member: {
        Args: { member_id: string; new_role: string; target: string };
        Returns: undefined;
      };
      refresh_teaching_reference: {
        Args: { expected_version: number; target_course: string };
        Returns: number;
      };
      restore_teaching_plan: {
        Args: {
          expected_version: number;
          revision: number;
          target_course: string;
        };
        Returns: number;
      };
      revoke_invitation: { Args: { invite_id: string }; Returns: undefined };
      save_academic_year: {
        Args: {
          class_counts: number[];
          expected_version: number;
          school_year: number;
          target: string;
          terms: Json;
        };
        Returns: string;
      };
      confirm_academic_calendar: {
        Args: { expected_version: number; target: string; year_id: string };
        Returns: string;
      };
      save_annual_plan: {
        Args: {
          expected_version: number;
          payload: Json;
          target: string;
          year_id: string;
        };
        Returns: number;
      };
      save_curriculum: {
        Args: { entries: Json; expected_version: number; target_plan: string };
        Returns: number;
      };
      save_semesters: {
        Args: {
          expected_version: number;
          target: string;
          terms: Json;
          year_id: string;
        };
        Returns: number;
      };
      save_teaching_course: {
        Args: {
          copy_from?: string;
          expected_version: number;
          settings: Json;
          target: string;
          target_course: string;
        };
        Returns: string;
      };
      set_teaching_plan_editors: {
        Args: {
          target_course: string;
          expected_version: number;
          editors: string[];
        };
        Returns: number;
      };
      import_national_standard: {
        Args: {target:string;official_id?:string|null;source_hash?:string|null;source_code?:string|null};
        Returns: Json;
      };
      read_school_education_events: { Args: {target:string;year_id:string}; Returns:Json };
      save_school_education_events: { Args: {target:string;year_id:string;expected_version:number;payload:Json}; Returns:number };
      read_school_education_progress: { Args: {target:string;year_id:string}; Returns:Json };
      read_school_education_operation: { Args: {target:string;year_id:string}; Returns:Json };
      save_school_education_operation: { Args: {target:string;year_id:string;expected_version:number;payload:Json}; Returns:number };
      read_school_education_requirements: {
        Args: { target: string; year_id: string; revision?: number | null };
        Returns: Json;
      };
      save_school_education_requirements: {
        Args: { target: string; year_id: string; expected_version: number; payload: Json };
        Returns: number;
      };
      list_school_education_requirement_versions: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_school_cross_curricular: {
        Args: { target: string; year_id: string; expected_version: number; payload: Json };
        Returns: number;
      };
      read_school_cross_curricular: {
        Args: { target: string; year_id: string; revision?: number | null };
        Returns: Json;
      };
      list_school_cross_curricular_versions: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      read_teaching_document_header: { Args: { target_course: string }; Returns: Json };
      save_teaching_document_header: { Args: { target_course: string; expected_version: number; values_to_save: Json }; Returns: number };
      read_teaching_collection_targets: { Args: { target:string;year_id:string }; Returns:Json };
      save_teaching_collection_targets: { Args: {target:string;year_id:string;expected_version:number;entries:Json}; Returns:number };
      read_dynamic_teaching_draft: { Args: { target_course: string; term: number }; Returns: Json };
      read_dynamic_lesson_release: { Args: { target_course: string; expected_version: number }; Returns: Json };
      save_teaching_document_release: { Args: { target_course: string; term: number; expected_version: number; expected_draft: number; payload: Json; plan: Json }; Returns: Json };
      save_dynamic_lesson_release: { Args: { target_course: string; term: number; expected_version: number; expected_draft: number; payload: Json; projected_units: Json }; Returns: Json };
      save_dynamic_teaching_draft: { Args: { target_course: string; term: number; expected_version: number; payload: Json }; Returns: Json };
      save_teaching_template_catalog: {
        Args: { target: string; year_id: string; expected_version: number; payload: Json };
        Returns: number;
      };
      publish_teaching_request: { Args: { target: string; year_id: string; payload: Json }; Returns: string };
      list_teaching_requests: { Args: { target: string; year_id: string }; Returns: Json };
      start_teaching_request: { Args: { target: string; year_id: string; request_id: string; grade: number; subject_id: string }; Returns: string };
      distribute_teaching_documents: {
        Args: { target: string; year_id: string; expected_version: number; recipients: Json };
        Returns: Json;
      };
      read_teaching_template_catalog: {
        Args: { target: string; year_id: string; revision?: number | null };
        Returns: Json;
      };
      list_teaching_template_catalog_versions: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_school_teaching_format: {
        Args: { target: string; year_id: string; expected_version: number; payload: Json };
        Returns: number;
      };
      read_school_teaching_format: {
        Args: { target: string; year_id: string; revision?: number | null };
        Returns: Json;
      };
      list_school_teaching_format_versions: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_school_assessment_policy: {
        Args: { target: string; year_id: string; expected_version: number; payload: Json };
        Returns: number;
      };
      read_school_assessment_policy: {
        Args: { target: string; year_id: string; revision?: number | null };
        Returns: Json;
      };
      list_school_assessment_policy_versions: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_school_assessment_rules: {
        Args: { target: string; year_id: string; expected_version: number; payload: Json };
        Returns: number;
      };
      read_school_assessment_rules: {
        Args: { target: string; year_id: string; revision?: number | null };
        Returns: Json;
      };
      list_school_assessment_rule_versions: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      save_teaching_deadlines: {
        Args: { target: string; year_id: string; term: number; expected_version: number; lesson_date: string | null; assessment_date: string | null };
        Returns: number;
      };
      teaching_deadline_data: {
        Args: { target: string; year_id: string };
        Returns: Json;
      };
      submit_teaching_version: {
        Args: { target_course: string; expected_version: number; scopes: string[] };
        Returns: Json;
      };
      change_teaching_submission: {
        Args: { target_submission: string; expected_status: string; next_status: string; note?: string };
        Returns: undefined;
      };
      request_teaching_corrections: {
        Args: { target_submission: string; expected_status: string; note: string; comments: Json };
        Returns: undefined;
      };
      list_teaching_submissions: {
        Args: { target: string; year_id: string; target_course?: string };
        Returns: Json;
      };
      read_teaching_submission: {
        Args: { target_submission: string };
        Returns: Json;
      };
      save_teaching_plan: {
        Args: {
          confirm_plan?: boolean;
          expected_version: number;
          payload: Json;
          target_course: string;
        };
        Returns: number;
      };
      set_school_type: {
        Args: { new_school_type: string; target: string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
