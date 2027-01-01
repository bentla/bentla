
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_type": string,"created_at": string,"details": NonNullable<Json>,"entity_id": string | null,"entity_type": string,"id": number,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_type"?: string,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type": string,"id"?: never,"org_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_type"?: string,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_logs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "assigned_to": string | null,"confirmed_at": string | null,"contact_id": string | null,"created_at": string,"ends_at": string | null,"external_id": string | null,"id": string,"location": string,"org_id": string,"proposed_slots": NonNullable<Json>,"provider": string,"report": Json | null,"request_id": string,"starts_at": string | null,"status": string,"sync_error": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"confirmed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"ends_at"?: string | null,"external_id"?: string | null,"id"?: string,"location"?: string,"org_id": string,"proposed_slots"?: NonNullable<Json>,"provider"?: string,"report"?: Json | null,"request_id": string,"starts_at"?: string | null,"status"?: string,"sync_error"?: string | null
                  }
                  Update: {
                    "assigned_to"?: string | null,"confirmed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"ends_at"?: string | null,"external_id"?: string | null,"id"?: string,"location"?: string,"org_id"?: string,"proposed_slots"?: NonNullable<Json>,"provider"?: string,"report"?: Json | null,"request_id"?: string,"starts_at"?: string | null,"status"?: string,"sync_error"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_contact_id_org_id_fkey"
      columns: ["contact_id","org_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "appointments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_request_id_org_id_fkey"
      columns: ["request_id","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"attachments": {
                  Row: {
                    "appointment_id": string | null,"created_at": string,"filename": string,"form_id": string | null,"id": string,"message_id": string | null,"mime_type": string,"org_id": string,"request_id": string | null,"size_bytes": number,"status": string,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"created_at"?: string,"filename": string,"form_id"?: string | null,"id"?: string,"message_id"?: string | null,"mime_type": string,"org_id": string,"request_id"?: string | null,"size_bytes": number,"status"?: string,"storage_path": string
                  }
                  Update: {
                    "appointment_id"?: string | null,"created_at"?: string,"filename"?: string,"form_id"?: string | null,"id"?: string,"message_id"?: string | null,"mime_type"?: string,"org_id"?: string,"request_id"?: string | null,"size_bytes"?: number,"status"?: string,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_appointment_id_org_id_fkey"
      columns: ["appointment_id","org_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "attachments_form_id_org_id_fkey"
      columns: ["form_id","org_id"]
isOneToOne: false
      referencedRelation: "forms"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "attachments_message_id_org_id_fkey"
      columns: ["message_id","org_id"]
isOneToOne: false
      referencedRelation: "email_messages"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "attachments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attachments_request_id_org_id_fkey"
      columns: ["request_id","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"org_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "companies_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"contacts": {
                  Row: {
                    "company_id": string | null,"created_at": string,"email": string | null,"erased_at": string | null,"id": string,"name": string,"org_id": string,"phone": string | null,"unsubscribed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id"?: string | null,"created_at"?: string,"email"?: string | null,"erased_at"?: string | null,"id"?: string,"name"?: string,"org_id": string,"phone"?: string | null,"unsubscribed_at"?: string | null
                  }
                  Update: {
                    "company_id"?: string | null,"created_at"?: string,"email"?: string | null,"erased_at"?: string | null,"id"?: string,"name"?: string,"org_id"?: string,"phone"?: string | null,"unsubscribed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "contacts_company_id_org_id_fkey"
      columns: ["company_id","org_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "contacts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"email_messages": {
                  Row: {
                    "analyzer": string | null,"body_text": string,"classification": string | null,"confidence": number | null,"created_at": string,"direction": string,"error": string | null,"extraction": NonNullable<Json>,"from_email": string,"from_name": string,"id": string,"occurred_at": string,"org_id": string,"provider": string,"provider_message_id": string,"quote_id": string | null,"request_id": string | null,"review_reason": string | null,"review_status": string,"reviewed_by": string | null,"rfc_message_id": string | null,"status": string,"subject": string,"template_key": string | null,"thread_id": string,"to_email": string,"workflow_run_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "analyzer"?: string | null,"body_text"?: string,"classification"?: string | null,"confidence"?: number | null,"created_at"?: string,"direction": string,"error"?: string | null,"extraction"?: NonNullable<Json>,"from_email"?: string,"from_name"?: string,"id"?: string,"occurred_at"?: string,"org_id": string,"provider": string,"provider_message_id": string,"quote_id"?: string | null,"request_id"?: string | null,"review_reason"?: string | null,"review_status"?: string,"reviewed_by"?: string | null,"rfc_message_id"?: string | null,"status": string,"subject"?: string,"template_key"?: string | null,"thread_id": string,"to_email"?: string,"workflow_run_id"?: string | null
                  }
                  Update: {
                    "analyzer"?: string | null,"body_text"?: string,"classification"?: string | null,"confidence"?: number | null,"created_at"?: string,"direction"?: string,"error"?: string | null,"extraction"?: NonNullable<Json>,"from_email"?: string,"from_name"?: string,"id"?: string,"occurred_at"?: string,"org_id"?: string,"provider"?: string,"provider_message_id"?: string,"quote_id"?: string | null,"request_id"?: string | null,"review_reason"?: string | null,"review_status"?: string,"reviewed_by"?: string | null,"rfc_message_id"?: string | null,"status"?: string,"subject"?: string,"template_key"?: string | null,"thread_id"?: string,"to_email"?: string,"workflow_run_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_messages_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_messages_quote_id_org_id_fkey"
      columns: ["quote_id","org_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "email_messages_request_id_org_id_fkey"
      columns: ["request_id","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "email_messages_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_messages_thread_id_org_id_fkey"
      columns: ["thread_id","org_id"]
isOneToOne: false
      referencedRelation: "email_threads"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "email_messages_workflow_run_id_fkey"
      columns: ["workflow_run_id"]
isOneToOne: false
      referencedRelation: "workflow_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"email_templates": {
                  Row: {
                    "body": string,"id": string,"key": string,"org_id": string,"subject": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"id"?: string,"key": string,"org_id": string,"subject": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"id"?: string,"key"?: string,"org_id"?: string,"subject"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_templates_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"email_threads": {
                  Row: {
                    "contact_id": string | null,"id": string,"last_message_at": string,"org_id": string,"provider": string,"provider_thread_id": string,"request_id": string | null,"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id"?: string | null,"id"?: string,"last_message_at"?: string,"org_id": string,"provider": string,"provider_thread_id": string,"request_id"?: string | null,"subject"?: string
                  }
                  Update: {
                    "contact_id"?: string | null,"id"?: string,"last_message_at"?: string,"org_id"?: string,"provider"?: string,"provider_thread_id"?: string,"request_id"?: string | null,"subject"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_threads_contact_id_org_id_fkey"
      columns: ["contact_id","org_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "email_threads_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_threads_request_id_org_id_fkey"
      columns: ["request_id","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"form_fields": {
                  Row: {
                    "created_at": string,"form_id": string,"help": string,"id": string,"key": string,"label": string,"options": NonNullable<Json>,"org_id": string,"position": number,"required": boolean,"role": string | null,"step": number,"type": string,"unit": string,"visible_if": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"form_id": string,"help"?: string,"id"?: string,"key": string,"label": string,"options"?: NonNullable<Json>,"org_id": string,"position"?: number,"required"?: boolean,"role"?: string | null,"step"?: number,"type": string,"unit"?: string,"visible_if"?: NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"form_id"?: string,"help"?: string,"id"?: string,"key"?: string,"label"?: string,"options"?: NonNullable<Json>,"org_id"?: string,"position"?: number,"required"?: boolean,"role"?: string | null,"step"?: number,"type"?: string,"unit"?: string,"visible_if"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "form_fields_form_id_org_id_fkey"
      columns: ["form_id","org_id"]
isOneToOne: false
      referencedRelation: "forms"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "form_fields_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"forms": {
                  Row: {
                    "accent_color": string,"allowed_origins": (string)[],"created_at": string,"id": string,"intro": string,"is_default": boolean,"name": string,"org_id": string,"privacy_notice": string,"public_key": string,"published": boolean,"steps": (string)[],"success_message": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accent_color"?: string,"allowed_origins"?: (string)[],"created_at"?: string,"id"?: string,"intro"?: string,"is_default"?: boolean,"name": string,"org_id": string,"privacy_notice"?: string,"public_key"?: string,"published"?: boolean,"steps"?: (string)[],"success_message"?: string,"title"?: string
                  }
                  Update: {
                    "accent_color"?: string,"allowed_origins"?: (string)[],"created_at"?: string,"id"?: string,"intro"?: string,"is_default"?: boolean,"name"?: string,"org_id"?: string,"privacy_notice"?: string,"public_key"?: string,"published"?: boolean,"steps"?: (string)[],"success_message"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "forms_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_connections": {
                  Row: {
                    "account_email": string,"config": NonNullable<Json>,"created_at": string,"created_by": string | null,"id": string,"last_error": string | null,"last_synced_at": string | null,"org_id": string,"provider": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_email"?: string,"config"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"org_id": string,"provider": string,"status"?: string
                  }
                  Update: {
                    "account_email"?: string,"config"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"org_id"?: string,"provider"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_connections_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "integration_connections_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_secrets": {
                  Row: {
                    "ciphertext": string,"connection_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ciphertext": string,"connection_id": string,"updated_at"?: string
                  }
                  Update: {
                    "ciphertext"?: string,"connection_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_secrets_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: true
      referencedRelation: "integration_connections"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"created_by": string | null,"email": string,"expires_at": string,"id": string,"org_id": string,"role": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"email": string,"expires_at"?: string,"id"?: string,"org_id": string,"role": string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string,"expires_at"?: string,"id"?: string,"org_id"?: string,"role"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"org_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"org_id": string,"role": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"org_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"org_counters": {
                  Row: {
                    "org_id": string,"prefix": string,"value": number,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "org_id": string,"prefix": string,"value": number,"year": number
                  }
                  Update: {
                    "org_id"?: string,"prefix"?: string,"value"?: number,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_counters_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"id": string,"is_demo": boolean,"name": string,"qualification": NonNullable<Json>,"sector": string,"settings": NonNullable<Json>,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name": string,"qualification"?: NonNullable<Json>,"sector"?: string,"settings"?: NonNullable<Json>,"slug": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string,"qualification"?: NonNullable<Json>,"sector"?: string,"settings"?: NonNullable<Json>,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pricing_rules": {
                  Row: {
                    "active": boolean,"billing_model": string,"coefficient": number,"conditions": NonNullable<Json>,"created_at": string,"discounts": NonNullable<Json>,"frequencies": NonNullable<Json>,"frequency_field": string | null,"id": string,"is_demo": boolean,"minimum_cents": number,"name": string,"org_id": string,"priority": number,"quantity_field": string | null,"service_id": string,"travel_fee_cents": number,"unit_label": string,"unit_price_cents": number,"units_per_hour": number | null,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"billing_model": string,"coefficient"?: number,"conditions"?: NonNullable<Json>,"created_at"?: string,"discounts"?: NonNullable<Json>,"frequencies"?: NonNullable<Json>,"frequency_field"?: string | null,"id"?: string,"is_demo"?: boolean,"minimum_cents"?: number,"name": string,"org_id": string,"priority"?: number,"quantity_field"?: string | null,"service_id": string,"travel_fee_cents"?: number,"unit_label"?: string,"unit_price_cents": number,"units_per_hour"?: number | null,"vat_rate": number
                  }
                  Update: {
                    "active"?: boolean,"billing_model"?: string,"coefficient"?: number,"conditions"?: NonNullable<Json>,"created_at"?: string,"discounts"?: NonNullable<Json>,"frequencies"?: NonNullable<Json>,"frequency_field"?: string | null,"id"?: string,"is_demo"?: boolean,"minimum_cents"?: number,"name"?: string,"org_id"?: string,"priority"?: number,"quantity_field"?: string | null,"service_id"?: string,"travel_fee_cents"?: number,"unit_label"?: string,"unit_price_cents"?: number,"units_per_hour"?: number | null,"vat_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pricing_rules_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pricing_rules_service_id_org_id_fkey"
      columns: ["service_id","org_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"quote_items": {
                  Row: {
                    "description": string,"discount_percent": number,"id": string,"line_total_cents": number | null,"org_id": string,"position": number,"quantity": number,"quote_id": string,"unit": string,"unit_price_cents": number,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"discount_percent"?: number,"id"?: string,"line_total_cents"?: never,"org_id": string,"position"?: number,"quantity": number,"quote_id": string,"unit"?: string,"unit_price_cents": number,"vat_rate": number
                  }
                  Update: {
                    "description"?: string,"discount_percent"?: number,"id"?: string,"line_total_cents"?: never,"org_id"?: string,"position"?: number,"quantity"?: number,"quote_id"?: string,"unit"?: string,"unit_price_cents"?: number,"vat_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quote_items_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_items_quote_id_org_id_fkey"
      columns: ["quote_id","org_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"quote_requests": {
                  Row: {
                    "answers": NonNullable<Json>,"assigned_to": string | null,"company_id": string | null,"company_norm": string | null,"completeness": number,"contact_id": string | null,"created_at": string,"duplicate_dismissed": boolean,"duplicate_of": string | null,"email_norm": string | null,"form_id": string | null,"id": string,"idempotency_key": string | null,"in_service_area": boolean | null,"is_urgent": boolean,"missing_fields": (string)[],"needs_review": boolean,"org_id": string,"phone_norm": string | null,"postal_code": string | null,"reference": string,"requires_visit": boolean,"review_reasons": (string)[],"service_id": string | null,"source": string,"status": string,"status_changed_at": string,"suggestions": NonNullable<Json>,"updated_at": string,"visit_override": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"assigned_to"?: string | null,"company_id"?: string | null,"company_norm"?: string | null,"completeness"?: number,"contact_id"?: string | null,"created_at"?: string,"duplicate_dismissed"?: boolean,"duplicate_of"?: string | null,"email_norm"?: string | null,"form_id"?: string | null,"id"?: string,"idempotency_key"?: string | null,"in_service_area"?: boolean | null,"is_urgent"?: boolean,"missing_fields"?: (string)[],"needs_review"?: boolean,"org_id": string,"phone_norm"?: string | null,"postal_code"?: string | null,"reference"?: string,"requires_visit"?: boolean,"review_reasons"?: (string)[],"service_id"?: string | null,"source": string,"status"?: string,"status_changed_at"?: string,"suggestions"?: NonNullable<Json>,"updated_at"?: string,"visit_override"?: boolean | null
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"assigned_to"?: string | null,"company_id"?: string | null,"company_norm"?: string | null,"completeness"?: number,"contact_id"?: string | null,"created_at"?: string,"duplicate_dismissed"?: boolean,"duplicate_of"?: string | null,"email_norm"?: string | null,"form_id"?: string | null,"id"?: string,"idempotency_key"?: string | null,"in_service_area"?: boolean | null,"is_urgent"?: boolean,"missing_fields"?: (string)[],"needs_review"?: boolean,"org_id"?: string,"phone_norm"?: string | null,"postal_code"?: string | null,"reference"?: string,"requires_visit"?: boolean,"review_reasons"?: (string)[],"service_id"?: string | null,"source"?: string,"status"?: string,"status_changed_at"?: string,"suggestions"?: NonNullable<Json>,"updated_at"?: string,"visit_override"?: boolean | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "quote_requests_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_requests_company_id_org_id_fkey"
      columns: ["company_id","org_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "quote_requests_contact_id_org_id_fkey"
      columns: ["contact_id","org_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "quote_requests_duplicate_of_org_id_fkey"
      columns: ["duplicate_of","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "quote_requests_form_id_org_id_fkey"
      columns: ["form_id","org_id"]
isOneToOne: false
      referencedRelation: "forms"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "quote_requests_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_requests_service_id_org_id_fkey"
      columns: ["service_id","org_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"quote_versions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"org_id": string,"quote_id": string,"snapshot": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"org_id": string,"quote_id": string,"snapshot": NonNullable<Json>,"version": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"org_id"?: string,"quote_id"?: string,"snapshot"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quote_versions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_versions_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_versions_quote_id_org_id_fkey"
      columns: ["quote_id","org_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"quotes": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"billing_period": string,"contact_id": string | null,"contract_end_date": string | null,"created_at": string,"created_by": string | null,"decided_at": string | null,"decision_note": string,"decision_source": string | null,"discount_cents": number,"discount_percent": number,"id": string,"is_demo": boolean,"kind": string,"notes": string,"number": string,"org_id": string,"request_id": string | null,"sent_at": string | null,"status": string,"subtotal_cents": number,"title": string,"total_cents": number,"updated_at": string,"valid_until": string | null,"vat_cents": number,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"billing_period"?: string,"contact_id"?: string | null,"contract_end_date"?: string | null,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decision_note"?: string,"decision_source"?: string | null,"discount_cents"?: number,"discount_percent"?: number,"id"?: string,"is_demo"?: boolean,"kind"?: string,"notes"?: string,"number"?: string,"org_id": string,"request_id"?: string | null,"sent_at"?: string | null,"status"?: string,"subtotal_cents"?: number,"title"?: string,"total_cents"?: number,"updated_at"?: string,"valid_until"?: string | null,"vat_cents"?: number,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"billing_period"?: string,"contact_id"?: string | null,"contract_end_date"?: string | null,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decision_note"?: string,"decision_source"?: string | null,"discount_cents"?: number,"discount_percent"?: number,"id"?: string,"is_demo"?: boolean,"kind"?: string,"notes"?: string,"number"?: string,"org_id"?: string,"request_id"?: string | null,"sent_at"?: string | null,"status"?: string,"subtotal_cents"?: number,"title"?: string,"total_cents"?: number,"updated_at"?: string,"valid_until"?: string | null,"vat_cents"?: number,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quotes_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_contact_id_org_id_fkey"
      columns: ["contact_id","org_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "quotes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_request_id_org_id_fkey"
      columns: ["request_id","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "hits": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "hits"?: number,"key": string,"window_start": string
                  }
                  Update: {
                    "hits"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"services": {
                  Row: {
                    "active": boolean,"created_at": string,"description": string,"id": string,"key": string,"keywords": (string)[],"name": string,"org_id": string,"position": number,"requires_visit": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"key": string,"keywords"?: (string)[],"name": string,"org_id": string,"position"?: number,"requires_visit"?: boolean
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"key"?: string,"keywords"?: (string)[],"name"?: string,"org_id"?: string,"position"?: number,"requires_visit"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"users": {
                  Row: {
                    "created_at": string,"email": string,"full_name": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"full_name"?: string,"id": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"workflow_runs": {
                  Row: {
                    "appointment_id": string | null,"approved": boolean,"attempt": number,"claimed_at": string | null,"contact_id": string | null,"created_at": string,"dedupe_key": string,"error": string | null,"executed_at": string | null,"id": string,"org_id": string,"quote_id": string | null,"request_id": string | null,"scheduled_for": string,"status": string,"stop_reason": string | null,"tries": number,"workflow_id": string,"workflow_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"approved"?: boolean,"attempt"?: number,"claimed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"dedupe_key": string,"error"?: string | null,"executed_at"?: string | null,"id"?: string,"org_id": string,"quote_id"?: string | null,"request_id"?: string | null,"scheduled_for": string,"status"?: string,"stop_reason"?: string | null,"tries"?: number,"workflow_id": string,"workflow_key": string
                  }
                  Update: {
                    "appointment_id"?: string | null,"approved"?: boolean,"attempt"?: number,"claimed_at"?: string | null,"contact_id"?: string | null,"created_at"?: string,"dedupe_key"?: string,"error"?: string | null,"executed_at"?: string | null,"id"?: string,"org_id"?: string,"quote_id"?: string | null,"request_id"?: string | null,"scheduled_for"?: string,"status"?: string,"stop_reason"?: string | null,"tries"?: number,"workflow_id"?: string,"workflow_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workflow_runs_appointment_id_org_id_fkey"
      columns: ["appointment_id","org_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "workflow_runs_contact_id_org_id_fkey"
      columns: ["contact_id","org_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "workflow_runs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workflow_runs_quote_id_org_id_fkey"
      columns: ["quote_id","org_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "workflow_runs_request_id_org_id_fkey"
      columns: ["request_id","org_id"]
isOneToOne: false
      referencedRelation: "quote_requests"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "workflow_runs_workflow_id_org_id_fkey"
      columns: ["workflow_id","org_id"]
isOneToOne: false
      referencedRelation: "workflows"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"workflows": {
                  Row: {
                    "activated_by": string | null,"approval_required": boolean,"delay_hours": number,"enabled": boolean,"enabled_at": string | null,"id": string,"key": string,"max_attempts": number,"mode": string,"org_id": string,"repeat_hours": number
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_by"?: string | null,"approval_required"?: boolean,"delay_hours"?: number,"enabled"?: boolean,"enabled_at"?: string | null,"id"?: string,"key": string,"max_attempts"?: number,"mode"?: string,"org_id": string,"repeat_hours"?: number
                  }
                  Update: {
                    "activated_by"?: string | null,"approval_required"?: boolean,"delay_hours"?: number,"enabled"?: boolean,"enabled_at"?: string | null,"id"?: string,"key"?: string,"max_attempts"?: number,"mode"?: string,"org_id"?: string,"repeat_hours"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "workflows_activated_by_fkey"
      columns: ["activated_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workflows_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"check_rate_limit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"claim_workflow_runs":
{ Args: { "p_limit"?: number,"p_org": string }; Returns: {
              "appointment_id": string | null,
"approved": boolean,
"attempt": number,
"claimed_at": string | null,
"contact_id": string | null,
"created_at": string,
"dedupe_key": string,
"error": string | null,
"executed_at": string | null,
"id": string,
"org_id": string,
"quote_id": string | null,
"request_id": string | null,
"scheduled_for": string,
"status": string,
"stop_reason": string | null,
"tries": number,
"workflow_id": string,
"workflow_key": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "workflow_runs"
        isOneToOne: false
        isSetofReturn: true
      } },
"dashboard_kpis":
{ Args: { "p_from": string,"p_org": string,"p_to": string }; Returns: Json
                           },
"erase_contact":
{ Args: { "p_contact": string }; Returns: (string)[]
                           },
"form_allowed_origins":
{ Args: { "p_key": string }; Returns: (string)[]
                           },
"log_activity":
{ Args: { "p_action": string,"p_details"?: Json,"p_id": string,"p_org": string,"p_type": string }; Returns: undefined
                           },
"provision_organization":
{ Args: { "p_name": string,"p_slug": string,"p_template": Json }; Returns: string
                           },
"save_form":
{ Args: { "p_data": Json,"p_fields": Json,"p_form": string,"p_org": string }; Returns: undefined
                           },
"save_quote":
{ Args: { "p_data": Json,"p_items": Json,"p_org": string,"p_quote": string }; Returns: string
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
