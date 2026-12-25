export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_audit_logs: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          actor_role: string | null
          created_at: string
          details: string | null
          id: number
          ip_address: string | null
          target_id: string | null
          target_name: string | null
          target_type: string | null
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          details?: string | null
          id?: number
          ip_address?: string | null
          target_id?: string | null
          target_name?: string | null
          target_type?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          actor_role?: string | null
          created_at?: string
          details?: string | null
          id?: number
          ip_address?: string | null
          target_id?: string | null
          target_name?: string | null
          target_type?: string | null
        }
        Relationships: []
      }
      ai_abuse_blocks: {
        Row: {
          created_at: string
          id: string
          ip_address: string | null
          is_active: boolean
          reason: string
          visitor_key: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          ip_address?: string | null
          is_active?: boolean
          reason: string
          visitor_key?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          ip_address?: string | null
          is_active?: boolean
          reason?: string
          visitor_key?: string | null
        }
        Relationships: []
      }
      ai_abuse_events: {
        Row: {
          blocked: boolean
          created_at: string
          event_type: string
          id: string
          ip_address: string | null
          message: string | null
          severity: number
          visitor_key: string | null
        }
        Insert: {
          blocked?: boolean
          created_at?: string
          event_type: string
          id?: string
          ip_address?: string | null
          message?: string | null
          severity?: number
          visitor_key?: string | null
        }
        Update: {
          blocked?: boolean
          created_at?: string
          event_type?: string
          id?: string
          ip_address?: string | null
          message?: string | null
          severity?: number
          visitor_key?: string | null
        }
        Relationships: []
      }
      ai_consult_feedback: {
        Row: {
          comment: string | null
          consult_id: string
          created_at: string
          id: string
          question_text: string | null
          rating: number
          turn_index: number
          turn_text: string | null
        }
        Insert: {
          comment?: string | null
          consult_id: string
          created_at?: string
          id?: string
          question_text?: string | null
          rating: number
          turn_index: number
          turn_text?: string | null
        }
        Update: {
          comment?: string | null
          consult_id?: string
          created_at?: string
          id?: string
          question_text?: string | null
          rating?: number
          turn_index?: number
          turn_text?: string | null
        }
        Relationships: []
      }
      ai_consult_logs: {
        Row: {
          consulted_at: string
          created_at: string
          id: string
          intent_category: string | null
          is_recommendation: boolean | null
          keywords: string[] | null
          location_type: string | null
          store_id: string | null
          visitor_key: string | null
        }
        Insert: {
          consulted_at?: string
          created_at?: string
          id?: string
          intent_category?: string | null
          is_recommendation?: boolean | null
          keywords?: string[] | null
          location_type?: string | null
          store_id?: string | null
          visitor_key?: string | null
        }
        Update: {
          consulted_at?: string
          created_at?: string
          id?: string
          intent_category?: string | null
          is_recommendation?: boolean | null
          keywords?: string[] | null
          location_type?: string | null
          store_id?: string | null
          visitor_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_consult_logs_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string | null
          id: string
          name: string
          name_en: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          name_en?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          name_en?: string | null
        }
        Relationships: []
      }
      chome_boundaries: {
        Row: {
          confidence: string
          id: string
          latitude: number
          longitude: number
          name: string
          sort_order: number
        }
        Insert: {
          confidence?: string
          id: string
          latitude: number
          longitude: number
          name: string
          sort_order: number
        }
        Update: {
          confidence?: string
          id?: string
          latitude?: number
          longitude?: number
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      chome_sections: {
        Row: {
          chome_id: number
          from_boundary_id: string | null
          road_id: string
          to_boundary_id: string | null
        }
        Insert: {
          chome_id: number
          from_boundary_id?: string | null
          road_id: string
          to_boundary_id?: string | null
        }
        Update: {
          chome_id?: number
          from_boundary_id?: string | null
          road_id?: string
          to_boundary_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chome_sections_chome_id_fkey"
            columns: ["chome_id"]
            isOneToOne: true
            referencedRelation: "chomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chome_sections_from_boundary_id_fkey"
            columns: ["from_boundary_id"]
            isOneToOne: false
            referencedRelation: "chome_boundaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chome_sections_road_id_fkey"
            columns: ["road_id"]
            isOneToOne: false
            referencedRelation: "map_roads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chome_sections_to_boundary_id_fkey"
            columns: ["to_boundary_id"]
            isOneToOne: false
            referencedRelation: "chome_boundaries"
            referencedColumns: ["id"]
          },
        ]
      }
      chomes: {
        Row: {
          color: string
          east_boundary: string | null
          id: number
          name: string
          ref_number_max: number | null
          ref_number_min: number | null
          road_name: string
          short_name: string
          sort_order: number
          west_boundary: string | null
        }
        Insert: {
          color: string
          east_boundary?: string | null
          id: number
          name: string
          ref_number_max?: number | null
          ref_number_min?: number | null
          road_name: string
          short_name: string
          sort_order: number
          west_boundary?: string | null
        }
        Update: {
          color?: string
          east_boundary?: string | null
          id?: number
          name?: string
          ref_number_max?: number | null
          ref_number_min?: number | null
          road_name?: string
          short_name?: string
          sort_order?: number
          west_boundary?: string | null
        }
        Relationships: []
      }
      content_reactions: {
        Row: {
          created_at: string
          id: number
          vendor_content_id: string
          visitor_key: string
        }
        Insert: {
          created_at?: string
          id?: number
          vendor_content_id: string
          visitor_key: string
        }
        Update: {
          created_at?: string
          id?: number
          vendor_content_id?: string
          visitor_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reactions_vendor_content_id_fkey"
            columns: ["vendor_content_id"]
            isOneToOne: false
            referencedRelation: "vendor_contents"
            referencedColumns: ["id"]
          },
        ]
      }
      inquiries: {
        Row: {
          assigned_to: string | null
          category: string
          created_at: string
          email: string
          id: string
          message: string
          name: string | null
          replied_at: string | null
          replied_by: string | null
          reply_notes: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          email: string
          id?: string
          message: string
          name?: string | null
          replied_at?: string | null
          replied_by?: string | null
          reply_notes?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string | null
          replied_at?: string | null
          replied_by?: string | null
          reply_notes?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      knowledge_entries: {
        Row: {
          category: string
          content: string
          id: string
          image_url: string | null
          title: string
          updated_at: string
        }
        Insert: {
          category?: string
          content: string
          id: string
          image_url?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          category?: string
          content?: string
          id?: string
          image_url?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      knowledge_embeddings: {
        Row: {
          category: string | null
          content: string | null
          embedding: string | null
          id: string
          image_url: string | null
          title: string | null
        }
        Insert: {
          category?: string | null
          content?: string | null
          embedding?: string | null
          id: string
          image_url?: string | null
          title?: string | null
        }
        Update: {
          category?: string | null
          content?: string | null
          embedding?: string | null
          id?: string
          image_url?: string | null
          title?: string | null
        }
        Relationships: []
      }
      location_assignments: {
        Row: {
          created_at: string | null
          id: string
          location_id: string
          market_date: string
          vendor_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          location_id: string
          market_date: string
          vendor_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          location_id?: string
          market_date?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_assignments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "market_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_assignments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      field_shop_locations: {
        Row: {
          accuracy_m: number | null
          chome_id: number | null
          created_at: string
          latitude: number | null
          longitude: number | null
          marker_id: string | null
          memo: string | null
          source: string | null
          store_number: number | null
          updated_at: string
          updated_by: string | null
          vendor_id: string
        }
        Insert: {
          accuracy_m?: number | null
          chome_id?: number | null
          created_at?: string
          latitude?: number | null
          longitude?: number | null
          marker_id?: string | null
          memo?: string | null
          source?: string | null
          store_number?: number | null
          updated_at?: string
          updated_by?: string | null
          vendor_id: string
        }
        Update: {
          accuracy_m?: number | null
          chome_id?: number | null
          created_at?: string
          latitude?: number | null
          longitude?: number | null
          marker_id?: string | null
          memo?: string | null
          source?: string | null
          store_number?: number | null
          updated_at?: string
          updated_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_shop_locations_chome_id_fkey"
            columns: ["chome_id"]
            isOneToOne: false
            referencedRelation: "chomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_shop_locations_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      markets: {
        Row: {
          created_at: string
          id: string
          is_public: boolean
          marker_color: string
          marker_prefix: string | null
          name: string
          slug: string
          updated_at: string
          weekday: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_public?: boolean
          marker_color?: string
          marker_prefix?: string | null
          name: string
          slug: string
          updated_at?: string
          weekday: number
        }
        Update: {
          created_at?: string
          id?: string
          is_public?: boolean
          marker_color?: string
          marker_prefix?: string | null
          name?: string
          slug?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: []
      }
      market_areas: {
        Row: {
          badge_lat: number | null
          badge_lng: number | null
          badge_max_zoom: number | null
          badge_min_zoom: number | null
          created_at: string
          id: string
          label: string
          market_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          badge_lat?: number | null
          badge_lng?: number | null
          badge_max_zoom?: number | null
          badge_min_zoom?: number | null
          created_at?: string
          id?: string
          label: string
          market_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          badge_lat?: number | null
          badge_lng?: number | null
          badge_max_zoom?: number | null
          badge_min_zoom?: number | null
          created_at?: string
          id?: string
          label?: string
          market_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_areas_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
        ]
      }
      site_announcements: {
        Row: {
          body: string
          body_en: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          important: boolean
          published: boolean
          starts_at: string
          title: string
          title_en: string | null
          translation_status: string | null
          updated_at: string
        }
        Insert: {
          body: string
          body_en?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          important?: boolean
          published?: boolean
          starts_at?: string
          title: string
          title_en?: string | null
          translation_status?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          body_en?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          important?: boolean
          published?: boolean
          starts_at?: string
          title?: string
          title_en?: string | null
          translation_status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      guide_events: {
        Row: {
          created_at: string
          distance_meters: number | null
          event_type: string
          id: string
          kinds: string[]
          meta: Json | null
          origin_type: string | null
          preset_id: string | null
          spot_key: string | null
          visitor_key: string | null
          walk_minutes: number | null
        }
        Insert: {
          created_at?: string
          distance_meters?: number | null
          event_type: string
          id?: string
          kinds?: string[]
          meta?: Json | null
          origin_type?: string | null
          preset_id?: string | null
          spot_key?: string | null
          visitor_key?: string | null
          walk_minutes?: number | null
        }
        Update: {
          created_at?: string
          distance_meters?: number | null
          event_type?: string
          id?: string
          kinds?: string[]
          meta?: Json | null
          origin_type?: string | null
          preset_id?: string | null
          spot_key?: string | null
          visitor_key?: string | null
          walk_minutes?: number | null
        }
        Relationships: []
      }
      map_people_illustrations: {
        Row: {
          enabled: boolean
          id: string
          image_url: string
          latitude: number
          longitude: number
          market_id: string
          name: string
          weekdays: number[]
          width_px: number
        }
        Insert: {
          enabled?: boolean
          id?: string
          image_url: string
          latitude: number
          longitude: number
          market_id: string
          name: string
          weekdays: number[]
          width_px: number
        }
        Update: {
          enabled?: boolean
          id?: string
          image_url?: string
          latitude?: number
          longitude?: number
          market_id?: string
          name?: string
          weekdays?: number[]
          width_px?: number
        }
        Relationships: [
          {
            foreignKeyName: "map_people_illustrations_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
        ]
      }
      map_landmarks: {
        Row: {
          category: string
          created_at: string
          description: string
          external_url: string | null
          height_px: number
          image_url: string
          key: string
          latitude: number
          lines: string[]
          longitude: number
          name: string
          notes: string | null
          open_from: string | null
          open_until: string | null
          photo_credit: string | null
          photo_url: string | null
          show_at_min_zoom: boolean
          show_on_map: boolean
          tags: string[]
          transit_mode: string | null
          updated_at: string
          verified: boolean
          width_px: number
        }
        Insert: {
          category?: string
          created_at?: string
          description?: string
          external_url?: string | null
          height_px: number
          image_url: string
          key: string
          latitude: number
          lines?: string[]
          longitude: number
          name: string
          notes?: string | null
          open_from?: string | null
          open_until?: string | null
          photo_credit?: string | null
          photo_url?: string | null
          show_at_min_zoom?: boolean
          show_on_map?: boolean
          tags?: string[]
          transit_mode?: string | null
          updated_at?: string
          verified?: boolean
          width_px: number
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          external_url?: string | null
          height_px?: number
          image_url?: string
          key?: string
          latitude?: number
          lines?: string[]
          longitude?: number
          name?: string
          notes?: string | null
          open_from?: string | null
          open_until?: string | null
          photo_credit?: string | null
          photo_url?: string | null
          show_at_min_zoom?: boolean
          show_on_map?: boolean
          tags?: string[]
          transit_mode?: string | null
          updated_at?: string
          verified?: boolean
          width_px?: number
        }
        Relationships: []
      }
      map_layout_snapshots: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          landmarks_json: Json
          roads_json: Json
          route_config_json: Json
          route_json: Json
          shops_json: Json
          summary: Json | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          landmarks_json: Json
          roads_json?: Json
          route_config_json?: Json
          route_json?: Json
          shops_json: Json
          summary?: Json | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          landmarks_json?: Json
          roads_json?: Json
          route_config_json?: Json
          route_json?: Json
          shops_json?: Json
          summary?: Json | null
        }
        Relationships: []
      }
      map_road_markets: {
        Row: {
          market_id: string
          road_id: string
        }
        Insert: {
          market_id: string
          road_id: string
        }
        Update: {
          market_id?: string
          road_id?: string
        }
        Relationships: []
      }
      map_roads: {
        Row: {
          created_at: string
          id: string
          kind: string
          market_id: string
          name: string
          updated_at: string
          width_meters: number
        }
        Insert: {
          created_at?: string
          id: string
          kind?: string
          market_id?: string
          name: string
          updated_at?: string
          width_meters?: number
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          market_id?: string
          name?: string
          updated_at?: string
          width_meters?: number
        }
        Relationships: [
          {
            foreignKeyName: "map_roads_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
        ]
      }
      map_route_configs: {
        Row: {
          created_at: string
          key: string
          road_half_width_meters: number
          snap_distance_meters: number
          updated_at: string
          visible_distance_meters: number
        }
        Insert: {
          created_at?: string
          key: string
          road_half_width_meters?: number
          snap_distance_meters?: number
          updated_at?: string
          visible_distance_meters?: number
        }
        Update: {
          created_at?: string
          key?: string
          road_half_width_meters?: number
          snap_distance_meters?: number
          updated_at?: string
          visible_distance_meters?: number
        }
        Relationships: []
      }
      map_route_points: {
        Row: {
          branch_from_id: string | null
          created_at: string
          id: string
          latitude: number
          longitude: number
          road_id: string | null
          sort_order: number
        }
        Insert: {
          branch_from_id?: string | null
          created_at?: string
          id: string
          latitude: number
          longitude: number
          road_id?: string | null
          sort_order: number
        }
        Update: {
          branch_from_id?: string | null
          created_at?: string
          id?: string
          latitude?: number
          longitude?: number
          road_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "map_route_points_branch_from_id_fkey"
            columns: ["branch_from_id"]
            isOneToOne: false
            referencedRelation: "map_route_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "map_route_points_road_id_fkey"
            columns: ["road_id"]
            isOneToOne: false
            referencedRelation: "map_roads"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_market_attendance: {
        Row: { vendor_id: string; market_id: string; market_date: string; confirmed_at: string; will_attend: boolean }
        Insert: { vendor_id: string; market_id: string; market_date: string; confirmed_at?: string; will_attend?: boolean }
        Update: { vendor_id?: string; market_id?: string; market_date?: string; confirmed_at?: string; will_attend?: boolean }
        Relationships: [
          {
            foreignKeyName: "vendor_market_attendance_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_market_attendance_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
        ]
      }
      market_days: {
        Row: {
          market_id: string
          created_at: string
          image_url: string | null
          market_date: string
          note: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          market_id?: string
          created_at?: string
          image_url?: string | null
          market_date: string
          note?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          market_id?: string
          created_at?: string
          image_url?: string | null
          market_date?: string
          note?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "market_days_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
        ]
      }
      market_events: {
        Row: {
          market_id: string
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          end_date: string | null
          end_time: string | null
          event_date: string
          highlight_dates: string[]
          id: string
          image_url: string | null
          is_published: boolean
          location: string | null
          start_time: string | null
          title: string
          updated_at: string
        }
        Insert: {
          market_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          end_time?: string | null
          event_date: string
          highlight_dates?: string[]
          id?: string
          image_url?: string | null
          is_published?: boolean
          location?: string | null
          start_time?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          market_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_date?: string | null
          end_time?: string | null
          event_date?: string
          highlight_dates?: string[]
          id?: string
          image_url?: string | null
          is_published?: boolean
          location?: string | null
          start_time?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_events_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
        ]
      }
      market_locations: {
        Row: {
          area_id: string | null
          market_id: string
          branch_number: number | null
          chome_id: number | null
          chome_locked: boolean
          created_at: string | null
          district: string | null
          id: string
          latitude: number
          longitude: number
          marker_no: number | null
          official_number: number | null
          road_distance_m: number | null
          road_id: string | null
          road_offset_m: number | null
          road_side: string | null
          store_number: number
        }
        Insert: {
          area_id?: string | null
          market_id?: string
          branch_number?: number | null
          chome_id?: number | null
          chome_locked?: boolean
          created_at?: string | null
          district?: string | null
          id?: string
          latitude: number
          longitude: number
          marker_no?: number | null
          official_number?: number | null
          road_distance_m?: number | null
          road_id?: string | null
          road_offset_m?: number | null
          road_side?: string | null
          store_number: number
        }
        Update: {
          area_id?: string | null
          market_id?: string
          branch_number?: number | null
          chome_id?: number | null
          chome_locked?: boolean
          created_at?: string | null
          district?: string | null
          id?: string
          latitude?: number
          longitude?: number
          marker_no?: number | null
          official_number?: number | null
          road_distance_m?: number | null
          road_id?: string | null
          road_offset_m?: number | null
          road_side?: string | null
          store_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "market_locations_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "market_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_locations_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_locations_chome_id_fkey"
            columns: ["chome_id"]
            isOneToOne: false
            referencedRelation: "chomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_locations_road_id_fkey"
            columns: ["road_id"]
            isOneToOne: false
            referencedRelation: "map_roads"
            referencedColumns: ["id"]
          },
        ]
      }
      product_search_logs: {
        Row: {
          id: string
          keyword: string
          result_count: number
          searched_at: string
        }
        Insert: {
          id?: string
          keyword: string
          result_count?: number
          searched_at?: string
        }
        Update: {
          id?: string
          keyword?: string
          result_count?: number
          searched_at?: string
        }
        Relationships: []
      }
      product_seasons: {
        Row: {
          product_id: string
          season_id: number
        }
        Insert: {
          product_id: string
          season_id: number
        }
        Update: {
          product_id?: string
          season_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_seasons_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_seasons_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          created_at: string | null
          description: string | null
          id: string
          image_url: string | null
          is_available: boolean | null
          is_signature: boolean
          name: string
          price: number | null
          sort_order: number | null
          updated_at: string | null
          vendor_id: string
        }
        Insert: {
          category_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          is_available?: boolean | null
          is_signature?: boolean
          name: string
          price?: number | null
          sort_order?: number | null
          updated_at?: string | null
          vendor_id: string
        }
        Update: {
          category_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          is_available?: boolean | null
          is_signature?: boolean
          name?: string
          price?: number | null
          sort_order?: number | null
          updated_at?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          reason: string
          reporter_email: string | null
          reporter_id: string | null
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          target_id: string
          target_name: string | null
          target_type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reporter_email?: string | null
          reporter_id?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id: string
          target_name?: string | null
          target_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reporter_email?: string | null
          reporter_id?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id?: string
          target_name?: string | null
          target_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      seasons: {
        Row: {
          id: number
          name: string
        }
        Insert: {
          id: number
          name: string
        }
        Update: {
          id?: number
          name?: string
        }
        Relationships: []
      }
      shop_page_views: {
        Row: {
          id: string
          source: string | null
          vendor_id: string
          viewed_at: string
        }
        Insert: {
          id?: string
          source?: string | null
          vendor_id: string
          viewed_at?: string
        }
        Update: {
          id?: string
          source?: string | null
          vendor_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_page_views_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      store_knowledge: {
        Row: {
          content: string
          created_at: string
          embedding: string | null
          for_vendor: boolean
          for_visitors: boolean
          id: string
          sort_order: number
          store_id: string
          title: string
          updated_at: string
        }
        Insert: {
          content: string
          created_at?: string
          embedding?: string | null
          for_vendor?: boolean
          for_visitors?: boolean
          id?: string
          sort_order?: number
          store_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          embedding?: string | null
          for_vendor?: boolean
          for_visitors?: boolean
          id?: string
          sort_order?: number
          store_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_knowledge_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: []
      }
      vendor_ai_settings: {
        Row: {
          share_popular_with_visitors: boolean
          updated_at: string
          use_stats_in_vendor_help: boolean
          vendor_id: string
        }
        Insert: {
          share_popular_with_visitors?: boolean
          updated_at?: string
          use_stats_in_vendor_help?: boolean
          vendor_id: string
        }
        Update: {
          share_popular_with_visitors?: boolean
          updated_at?: string
          use_stats_in_vendor_help?: boolean
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_ai_settings_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_contents: {
        Row: {
          archive_opted_in: boolean
          body: string | null
          category_id: string | null
          created_at: string | null
          expires_at: string
          id: string
          image_url: string | null
          market_date: string | null
          market_id: string | null
          status: string
          title: string | null
          vendor_id: string
        }
        Insert: {
          archive_opted_in?: boolean
          body?: string | null
          category_id?: string | null
          created_at?: string | null
          expires_at: string
          id?: string
          image_url?: string | null
          market_date?: string | null
          market_id?: string | null
          status?: string
          title?: string | null
          vendor_id: string
        }
        Update: {
          archive_opted_in?: boolean
          body?: string | null
          category_id?: string | null
          created_at?: string | null
          expires_at?: string
          id?: string
          image_url?: string | null
          market_date?: string | null
          market_id?: string | null
          status?: string
          title?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_contents_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_contents_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_contents_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_embeddings: {
        Row: {
          content: string
          embedding: string
          shop_name: string | null
          store_number: number | null
          updated_at: string
          vendor_id: string
        }
        Insert: {
          content: string
          embedding: string
          shop_name?: string | null
          store_number?: number | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          content?: string
          embedding?: string
          shop_name?: string | null
          store_number?: number | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_embeddings_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_owner_profiles: {
        Row: {
          created_at: string
          is_public: boolean
          owner_name: string | null
          updated_at: string
          vendor_id: string
        }
        Insert: {
          created_at?: string
          is_public?: boolean
          owner_name?: string | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          is_public?: boolean
          owner_name?: string | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_owner_profiles_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_tour_seen: {
        Row: {
          seen_at: string
          tour_key: string
          vendor_id: string
        }
        Insert: {
          seen_at?: string
          tour_key: string
          vendor_id: string
        }
        Update: {
          seen_at?: string
          tour_key?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_tour_seen_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          business_hours_end: string | null
          business_hours_start: string | null
          category_id: string | null
          closed_dates: string[]
          created_at: string | null
          id: string
          listing_consent_note: string | null
          listing_consented_on: string | null
          listing_status: string
          photo_use_allowed: boolean
          main_product_prices: Json | null
          main_products: string[] | null
          payment_methods: string[] | null
          public_shop_id: number
          rain_policy: string | null
          role: string | null
          schedule: string[] | null
          shop_image_url: string | null
          shop_image_kind: string
          shop_name: string
          introduction: string | null
          sns_hp: string | null
          sns_instagram: string | null
          sns_x: string | null
          strength: string | null
          style: string | null
          style_tags: string[] | null
          updated_at: string | null
        }
        Insert: {
          business_hours_end?: string | null
          business_hours_start?: string | null
          category_id?: string | null
          closed_dates?: string[]
          created_at?: string | null
          id: string
          listing_consent_note?: string | null
          listing_consented_on?: string | null
          listing_status?: string
          photo_use_allowed?: boolean
          main_product_prices?: Json | null
          main_products?: string[] | null
          payment_methods?: string[] | null
          rain_policy?: string | null
          role?: string | null
          schedule?: string[] | null
          shop_image_url?: string | null
          shop_image_kind?: string
          shop_name: string
          introduction?: string | null
          sns_hp?: string | null
          sns_instagram?: string | null
          sns_x?: string | null
          strength?: string | null
          style?: string | null
          style_tags?: string[] | null
          updated_at?: string | null
        }
        Update: {
          business_hours_end?: string | null
          business_hours_start?: string | null
          category_id?: string | null
          closed_dates?: string[]
          created_at?: string | null
          id?: string
          listing_consent_note?: string | null
          listing_consented_on?: string | null
          listing_status?: string
          photo_use_allowed?: boolean
          main_product_prices?: Json | null
          main_products?: string[] | null
          payment_methods?: string[] | null
          rain_policy?: string | null
          role?: string | null
          schedule?: string[] | null
          shop_image_url?: string | null
          shop_image_kind?: string
          shop_name?: string
          introduction?: string | null
          sns_hp?: string | null
          sns_instagram?: string | null
          sns_x?: string | null
          strength?: string | null
          style?: string | null
          style_tags?: string[] | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      web_page_daily_summaries: {
        Row: {
          unique_visitors: number
          updated_at: string
          vendor_unique_visitors: number
          visit_date: string
        }
        Insert: {
          unique_visitors?: number
          updated_at?: string
          vendor_unique_visitors?: number
          visit_date: string
        }
        Update: {
          unique_visitors?: number
          updated_at?: string
          vendor_unique_visitors?: number
          visit_date?: string
        }
        Relationships: []
      }
      web_page_analytics: {
        Row: {
          created_at: string
          duration_seconds: number
          id: number
          path: string
          user_role: string | null
          visit_date: string
          visitor_key: string
        }
        Insert: {
          created_at?: string
          duration_seconds: number
          id?: number
          path: string
          user_role?: string | null
          visit_date: string
          visitor_key: string
        }
        Update: {
          created_at?: string
          duration_seconds?: number
          id?: number
          path?: string
          user_role?: string | null
          visit_date?: string
          visitor_key?: string
        }
        Relationships: []
      }
      web_vitals_samples: {
        Row: {
          created_at: string
          cls: number | null
          fcp_ms: number | null
          id: number
          inp_ms: number | null
          lcp_ms: number | null
          measured_on: string
          path: string
          sample_rate: number
          ttfb_ms: number | null
        }
        Insert: {
          created_at?: string
          cls?: number | null
          fcp_ms?: number | null
          id?: number
          inp_ms?: number | null
          lcp_ms?: number | null
          measured_on: string
          path: string
          sample_rate: number
          ttfb_ms?: number | null
        }
        Update: {
          created_at?: string
          cls?: number | null
          fcp_ms?: number | null
          id?: number
          inp_ms?: number | null
          lcp_ms?: number | null
          measured_on?: string
          path?: string
          sample_rate?: number
          ttfb_ms?: number | null
        }
        Relationships: []
      }
      web_visitor_daily_uniques: {
        Row: {
          created_at: string | null
          visit_date: string
          visitor_key: string
        }
        Insert: {
          created_at?: string | null
          visit_date: string
          visitor_key: string
        }
        Update: {
          created_at?: string | null
          visit_date?: string
          visitor_key?: string
        }
        Relationships: []
      }
      web_visitor_stats: {
        Row: {
          created_at: string | null
          updated_at: string | null
          visit_date: string
          visitor_count: number
        }
        Insert: {
          created_at?: string | null
          updated_at?: string | null
          visit_date: string
          visitor_count: number
        }
        Update: {
          created_at?: string | null
          updated_at?: string | null
          visit_date?: string
          visitor_count?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      count_story_occurrence_posts: {
        Args: { p_from: string; p_to: string }
        Returns: { market_id: string; market_date: string; post_count: number }[]
      }
      story_market_occurrences: {
        Args: { p_from: string; p_to: string }
        Returns: { market_id: string; market_slug: string; market_name: string; market_date: string; status: string; note: string | null }[]
      }
      admin_place_shop: {
        Args: {
          p_force?: boolean
          p_lat: number
          p_lng: number
          p_store_number: number
          p_vendor_id: string
        }
        Returns: Json
      }
      create_shop_with_marker: {
        Args: {
          p_category_id: string | null
          p_marker_id: string | null
          p_shop_name: string
          p_user_id: string
        }
        Returns: string
      }
      rename_market_area: {
        Args: { p_id: string; p_label: string }
        Returns: undefined
      }
      reorder_market_areas: {
        Args: { p_ids: string[]; p_market_id: string }
        Returns: undefined
      }
      get_reaction_counts: {
        Args: { content_ids: string[] }
        Returns: {
          cnt: number
          vendor_content_id: string
        }[]
      }
      match_knowledge_embeddings: {
        Args: {
          match_count: number
          match_threshold: number
          query_embedding: string
        }
        Returns: {
          id: string
          similarity: number
        }[]
      }
      match_store_knowledge: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
          target_store_id: string
        }
        Returns: {
          content: string
          id: string
          similarity: number
          store_id: string
        }[]
      }
      match_vendor_embeddings: {
        Args: {
          match_count: number
          match_threshold: number
          query_embedding: string
        }
        Returns: {
          similarity: number
          vendor_id: string
        }[]
      }
      replace_map_route_points: { Args: { p_points: Json }; Returns: undefined }
      restore_map_layout_snapshot: {
        Args: {
          p_landmarks: Json
          p_roads?: Json
          p_route_config: Json
          p_route_points: Json
          p_shops: Json
        }
        Returns: undefined
      }
      save_map_layout: {
        Args: {
          p_deleted_landmark_keys: Json
          p_deleted_location_ids: Json
          p_landmarks: Json
          p_points: Json
          p_removed_road_ids: Json
          p_roads: Json
          p_route_config: Json
          p_save_roads: boolean
          p_shop_positions: Json
          p_shops: Json
          p_vendors?: Json
        }
        Returns: Json
      }
      save_roads_and_points: {
        Args: { p_points: Json; p_removed_road_ids?: Json; p_roads: Json }
        Returns: undefined
      }
      set_market_location_road_positions: {
        Args: { p_positions: Json }
        Returns: number
      }
      track_home_visit: {
        Args: { p_visit_date: string; p_visitor_key: string }
        Returns: boolean
      }
      web_vitals_by_path: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: { estimated: number; metric: string; p75: number; path: string; samples: number }[]
      }
      web_vitals_purge: {
        Args: { p_keep_days?: number }
        Returns: number
      }
      web_vitals_summary: {
        Args: { p_from: string; p_to: string }
        Returns: { estimated: number; metric: string; p75: number; samples: number }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

