export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = 'Passenger' | 'Owner' | 'Conductor' | 'Admin';
export type BookingStatus = 'pending' | 'confirmed' | 'payment_failed' | 'cancelled' | 'boarded' | 'disputed';
export type BookingType = 'guest' | 'account';
export type SeatLockStatus = 'locked' | 'booked';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          name: string;
          email: string | null;
          phone: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          name: string;
          email?: string | null;
          phone?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string | null;
          phone?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      owners: {
        Row: {
          id: string;
          name: string;
          email: string | null;
          phone: string | null;
          nic: string | null;
          address: string | null;
          status: string;
          registered_at: string;
          settlement_mode: string;
          direct_settlement_status: string;
          payhere_merchant_id: string | null;
          payhere_merchant_secret_enc: string | null;
          payhere_sandbox: boolean;
          bank_name: string | null;
          bank_branch: string | null;
          bank_account_name: string | null;
          bank_account_number: string | null;
          settlement_verified_at: string | null;
        };
        Insert: {
          id: string;
          name: string;
          email?: string | null;
          phone?: string | null;
          nic?: string | null;
          address?: string | null;
          status?: string;
          registered_at?: string;
          settlement_mode?: string;
          direct_settlement_status?: string;
          payhere_merchant_id?: string | null;
          payhere_merchant_secret_enc?: string | null;
          payhere_sandbox?: boolean;
          bank_name?: string | null;
          bank_branch?: string | null;
          bank_account_name?: string | null;
          bank_account_number?: string | null;
          settlement_verified_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string | null;
          phone?: string | null;
          nic?: string | null;
          address?: string | null;
          status?: string;
          registered_at?: string;
          settlement_mode?: string;
          direct_settlement_status?: string;
          payhere_merchant_id?: string | null;
          payhere_merchant_secret_enc?: string | null;
          payhere_sandbox?: boolean;
          bank_name?: string | null;
          bank_branch?: string | null;
          bank_account_name?: string | null;
          bank_account_number?: string | null;
          settlement_verified_at?: string | null;
        };
        Relationships: [];
      };
      staff: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          phone: string | null;
          role: string;
          status: string;
          created_at: string;
        };
        Insert: {
          id: string;
          owner_id: string;
          name: string;
          phone?: string | null;
          role: string;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          phone?: string | null;
          role?: string;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      buses: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          reg_number: string;
          type: string;
          total_seats: number;
          seat_layout: Json;
          amenities: string[] | null;
          image_url: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          owner_id: string;
          name: string;
          reg_number: string;
          type: string;
          total_seats: number;
          seat_layout?: Json;
          amenities?: string[] | null;
          image_url?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          reg_number?: string;
          type?: string;
          total_seats?: number;
          seat_layout?: Json;
          amenities?: string[] | null;
          image_url?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      routes: {
        Row: {
          id: string;
          start_city: string;
          end_city: string;
          stops: Json;
          distance_km: number | null;
          est_duration: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          start_city: string;
          end_city: string;
          stops?: Json;
          distance_km?: number | null;
          est_duration?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          start_city?: string;
          end_city?: string;
          stops?: Json;
          distance_km?: number | null;
          est_duration?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      trips: {
        Row: {
          id: string;
          bus_id: string;
          owner_id: string;
          route_id: string | null;
          route_snapshot: Json;
          bus_snapshot: Json;
          departure_date: string;
          departure_time: string;
          arrival_time: string | null;
          duration: string | null;
          base_fare: number;
          fare_per_seat: number;
          operator_name: string | null;
          status: string;
          last_minute_enabled: boolean;
          last_minute_discount_pct: number;
          last_minute_window_minutes: number;
          last_minute_commission_rate: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          bus_id: string;
          owner_id: string;
          route_id?: string | null;
          route_snapshot: Json;
          bus_snapshot: Json;
          departure_date: string;
          departure_time: string;
          arrival_time?: string | null;
          duration?: string | null;
          base_fare: number;
          fare_per_seat: number;
          operator_name?: string | null;
          status?: string;
          last_minute_enabled?: boolean;
          last_minute_discount_pct?: number;
          last_minute_window_minutes?: number;
          last_minute_commission_rate?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          bus_id?: string;
          owner_id?: string;
          route_id?: string | null;
          route_snapshot?: Json;
          bus_snapshot?: Json;
          departure_date?: string;
          departure_time?: string;
          arrival_time?: string | null;
          duration?: string | null;
          base_fare?: number;
          fare_per_seat?: number;
          operator_name?: string | null;
          status?: string;
          last_minute_enabled?: boolean;
          last_minute_discount_pct?: number;
          last_minute_window_minutes?: number;
          last_minute_commission_rate?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bookings: {
        Row: {
          id: string;
          booking_reference: string;
          c_code: string | null;
          access_token: string;
          access_token_hash: string | null;
          booking_type: BookingType;
          trip_id: string;
          user_id: string | null;
          owner_id: string;
          passenger_name: string;
          passenger_phone: string;
          passenger_email: string | null;
          passenger_details: Json;
          seats: string[];
          total_amount: number;
          fares: Json;
          status: BookingStatus;
          boarded: boolean;
          boarded_at: string | null;
          boarded_by: string | null;
          payment_id: string | null;
          refund_id: string | null;
          trip_snapshot: Json;
          created_at: string;
          updated_at: string;
          cancelled_at: string | null;
        };
        Insert: {
          id: string;
          booking_reference: string;
          c_code?: string | null;
          access_token?: string;
          access_token_hash?: string | null;
          booking_type?: BookingType;
          trip_id: string;
          user_id?: string | null;
          owner_id: string;
          passenger_name: string;
          passenger_phone: string;
          passenger_email?: string | null;
          passenger_details?: Json;
          seats: string[];
          total_amount: number;
          fares?: Json;
          status?: BookingStatus;
          boarded?: boolean;
          boarded_at?: string | null;
          boarded_by?: string | null;
          payment_id?: string | null;
          refund_id?: string | null;
          trip_snapshot: Json;
          created_at?: string;
          updated_at?: string;
          cancelled_at?: string | null;
        };
        Update: {
          id?: string;
          booking_reference?: string;
          c_code?: string | null;
          access_token?: string;
          access_token_hash?: string | null;
          booking_type?: BookingType;
          trip_id?: string;
          user_id?: string | null;
          owner_id?: string;
          passenger_name?: string;
          passenger_phone?: string;
          passenger_email?: string | null;
          passenger_details?: Json;
          seats?: string[];
          total_amount?: number;
          fares?: Json;
          status?: BookingStatus;
          boarded?: boolean;
          boarded_at?: string | null;
          boarded_by?: string | null;
          payment_id?: string | null;
          refund_id?: string | null;
          trip_snapshot?: Json;
          created_at?: string;
          updated_at?: string;
          cancelled_at?: string | null;
        };
        Relationships: [];
      };
      seat_locks: {
        Row: {
          id: number;
          trip_id: string;
          seat_id: string;
          user_id: string;
          booking_id: string | null;
          status: SeatLockStatus;
          expires_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          trip_id: string;
          seat_id: string;
          user_id: string;
          booking_id?: string | null;
          status?: SeatLockStatus;
          expires_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          trip_id?: string;
          seat_id?: string;
          user_id?: string;
          booking_id?: string | null;
          status?: SeatLockStatus;
          expires_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          booking_id: string;
          order_id: string;
          amount: number;
          currency: string;
          status: string;
          provider: string;
          payhere_payment_id: string | null;
          payment_method: string | null;
          settlement_mode: string;
          merchant_id: string | null;
          raw_notification: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          booking_id: string;
          order_id: string;
          amount: number;
          currency?: string;
          status?: string;
          provider?: string;
          payhere_payment_id?: string | null;
          payment_method?: string | null;
          settlement_mode?: string;
          merchant_id?: string | null;
          raw_notification?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          booking_id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          status?: string;
          provider?: string;
          payhere_payment_id?: string | null;
          payment_method?: string | null;
          settlement_mode?: string;
          merchant_id?: string | null;
          raw_notification?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      refunds: {
        Row: {
          id: string;
          booking_id: string;
          user_id: string;
          original_amount: number;
          refund_amount: number;
          refund_percentage: number;
          status: string;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          booking_id: string;
          user_id: string;
          original_amount: number;
          refund_amount: number;
          refund_percentage: number;
          status?: string;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          booking_id?: string;
          user_id?: string;
          original_amount?: number;
          refund_amount?: number;
          refund_percentage?: number;
          status?: string;
          notes?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      bus_reviews: {
        Row: {
          id: string;
          bus_id: string;
          booking_id: string | null;
          user_id: string | null;
          passenger_name: string | null;
          rating: number;
          comment: string | null;
          cleanliness_rating: number | null;
          punctuality_rating: number | null;
          comfort_rating: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          bus_id: string;
          booking_id?: string | null;
          user_id?: string | null;
          passenger_name?: string | null;
          rating: number;
          comment?: string | null;
          cleanliness_rating?: number | null;
          punctuality_rating?: number | null;
          comfort_rating?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          bus_id?: string;
          booking_id?: string | null;
          user_id?: string | null;
          passenger_name?: string | null;
          rating?: number;
          comment?: string | null;
          cleanliness_rating?: number | null;
          punctuality_rating?: number | null;
          comfort_rating?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      staff_trip_assignments: {
        Row: {
          id: number;
          trip_id: string;
          staff_id: string;
          assigned_role: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          trip_id: string;
          staff_id: string;
          assigned_role: string;
          created_at?: string;
        };
        Update: {
          id?: number;
          trip_id?: string;
          staff_id?: string;
          assigned_role?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          actor_role: string | null;
          action: string;
          resource_type: string;
          resource_id: string | null;
          metadata: Json;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          actor_role?: string | null;
          action: string;
          resource_type: string;
          resource_id?: string | null;
          metadata?: Json;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_id?: string | null;
          actor_role?: string | null;
          action?: string;
          resource_type?: string;
          resource_id?: string | null;
          metadata?: Json;
          ip_address?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      trip_tracking_sessions: {
        Row: {
          id: string;
          trip_id: string;
          bus_id: string;
          owner_id: string;
          status: string;
          started_at: string | null;
          ended_at: string | null;
          last_latitude: number | null;
          last_longitude: number | null;
          last_accuracy_m: number | null;
          last_speed_kmh: number | null;
          last_heading: number | null;
          last_seen_at: string | null;
          started_by: string | null;
          ended_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          trip_id: string;
          bus_id: string;
          owner_id: string;
          status?: string;
          started_at?: string | null;
          ended_at?: string | null;
          last_latitude?: number | null;
          last_longitude?: number | null;
          last_accuracy_m?: number | null;
          last_speed_kmh?: number | null;
          last_heading?: number | null;
          last_seen_at?: string | null;
          started_by?: string | null;
          ended_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          trip_id?: string;
          bus_id?: string;
          owner_id?: string;
          status?: string;
          started_at?: string | null;
          ended_at?: string | null;
          last_latitude?: number | null;
          last_longitude?: number | null;
          last_accuracy_m?: number | null;
          last_speed_kmh?: number | null;
          last_heading?: number | null;
          last_seen_at?: string | null;
          started_by?: string | null;
          ended_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      trip_tracking_points: {
        Row: {
          id: number;
          trip_id: string;
          owner_id: string;
          latitude: number;
          longitude: number;
          accuracy_m: number | null;
          speed_kmh: number | null;
          heading: number | null;
          recorded_at: string;
          source_user_id: string | null;
        };
        Insert: {
          id?: number;
          trip_id: string;
          owner_id: string;
          latitude: number;
          longitude: number;
          accuracy_m?: number | null;
          speed_kmh?: number | null;
          heading?: number | null;
          recorded_at?: string;
          source_user_id?: string | null;
        };
        Update: {
          id?: number;
          trip_id?: string;
          owner_id?: string;
          latitude?: number;
          longitude?: number;
          accuracy_m?: number | null;
          speed_kmh?: number | null;
          heading?: number | null;
          recorded_at?: string;
          source_user_id?: string | null;
        };
        Relationships: [];
      };
      owner_contacts: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          phone: string;
          normalized_phone: string;
          contact_type: string;
          bus_id: string | null;
          trip_id: string | null;
          linked_user_id: string | null;
          can_control_tracking: boolean;
          can_view_all_trips: boolean;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          phone: string;
          normalized_phone: string;
          contact_type: string;
          bus_id?: string | null;
          trip_id?: string | null;
          linked_user_id?: string | null;
          can_control_tracking?: boolean;
          can_view_all_trips?: boolean;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          phone?: string;
          normalized_phone?: string;
          contact_type?: string;
          bus_id?: string | null;
          trip_id?: string | null;
          linked_user_id?: string | null;
          can_control_tracking?: boolean;
          can_view_all_trips?: boolean;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      staff_invites: {
        Row: {
          id: string;
          owner_id: string;
          target_user_id: string;
          email: string;
          name: string;
          phone: string | null;
          role: string;
          status: string;
          created_at: string;
          responded_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          target_user_id: string;
          email: string;
          name: string;
          phone?: string | null;
          role: string;
          status?: string;
          created_at?: string;
          responded_at?: string | null;
        };
        Update: {
          id?: string;
          owner_id?: string;
          target_user_id?: string;
          email?: string;
          name?: string;
          phone?: string | null;
          role?: string;
          status?: string;
          created_at?: string;
          responded_at?: string | null;
        };
        Relationships: [];
      };
      owner_invites: {
        Row: {
          id: string;
          token_hash: string;
          operator_name: string | null;
          invited_email: string | null;
          created_by: string;
          status: string;
          claimed_by: string | null;
          claimed_at: string | null;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          token_hash: string;
          operator_name?: string | null;
          invited_email?: string | null;
          created_by: string;
          status?: string;
          claimed_by?: string | null;
          claimed_at?: string | null;
          expires_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          token_hash?: string;
          operator_name?: string | null;
          invited_email?: string | null;
          created_by?: string;
          status?: string;
          claimed_by?: string | null;
          claimed_at?: string | null;
          expires_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_pending_booking_atomic: {
        Args: {
          p_order_id: string;
          p_booking_reference: string;
          p_access_token_hash: string;
          p_booking_type: string;
          p_trip_id: string;
          p_user_id?: string | null;
          p_passenger_name?: string | null;
          p_passenger_phone?: string | null;
          p_passenger_email?: string | null;
          p_passenger_details?: Json;
          p_seat_ids: string[];
          p_duration_seconds?: number;
        };
        Returns: Json;
      };
      lock_seats_atomic: {
        Args: {
          p_trip_id: string;
          p_seat_ids: string[];
          p_user_id: string;
          p_booking_id?: string | null;
          p_duration_seconds?: number;
        };
        Returns: Json;
      };
      unlock_seat_atomic: {
        Args: {
          p_trip_id: string;
          p_seat_id: string;
          p_user_id: string;
        };
        Returns: boolean;
      };
      confirm_booking_seats_atomic: {
        Args: {
          p_trip_id: string;
          p_seat_ids: string[];
          p_booking_id: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      process_payment_webhook_atomic: {
        Args: {
          p_order_id: string;
          p_payment_id: string;
          p_amount: number;
          p_currency: string;
          p_status_code: string;
          p_raw_payload?: Json;
          p_settlement_mode?: string;
          p_merchant_id?: string | null;
        };
        Returns: Json;
      };
      board_passenger_atomic: {
        Args: {
          p_booking_id: string;
          p_conductor_id: string;
        };
        Returns: Json;
      };
      cancel_booking_atomic: {
        Args: {
          p_booking_id: string;
          p_caller_id?: string | null;
          p_access_token?: string | null;
          p_access_token_hash?: string | null;
          p_is_admin?: boolean;
        };
        Returns: Json;
      };
      lookup_booking_atomic: {
        Args: {
          p_reference: string;
          p_access_token?: string | null;
          p_caller_user_id?: string | null;
          p_phone?: string | null;
        };
        Returns: {
          success: boolean;
          reason?: string;
          message?: string;
          booking?: Record<string, unknown>;
          trip?: Record<string, unknown>;
        };
      };
      get_trip_seat_availability: {
        Args: {
          p_trip_id: string;
          p_caller_user_id?: string;
        };
        Returns: Array<{
          seat_id: string;
          status: string;
          is_mine: boolean;
          expires_at: string | null;
        }>;
      };
    };
  };
}
