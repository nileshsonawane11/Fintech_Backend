package com.fintech.notification;

import com.fintech.notification.repository.SupportTicketReplyRepository;
import com.fintech.notification.repository.SupportTicketRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:support_test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "eureka.client.enabled=false",
        "spring.cloud.discovery.enabled=false",
        "spring.kafka.listener.auto-startup=false"
})
class SupportTicketIntegrationTest {

    @Autowired
    private WebApplicationContext webApplicationContext;

    @Autowired
    private SupportTicketRepository supportTicketRepository;

    @Autowired
    private SupportTicketReplyRepository replyRepository;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
                .apply(springSecurity())
                .build();
        replyRepository.deleteAll();
        supportTicketRepository.deleteAll();
    }

    @Test
    void customerCanCreateListAndReplyAndOpsCanManageTickets() throws Exception {
        String createBody = """
                {
                  "category": "ACCOUNT_ISSUE",
                  "subject": "Statement missing entry",
                  "description": "My latest NEFT transfer entry is not appearing on screen."
                }
                """;

        MvcResult created = mockMvc.perform(post("/api/v1/support/tickets")
                        .with(jwt().jwt(j -> j.subject("cust-sub-1")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.ticketId").exists())
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andReturn();

        String json = created.getResponse().getContentAsString();
        String ticketId = json.replaceAll(".*\"ticketId\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(get("/api/v1/support/tickets")
                        .with(jwt().jwt(j -> j.subject("cust-sub-1"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].ticketId").value(ticketId))
                .andExpect(jsonPath("$[0].subject").value("Statement missing entry"));

        mockMvc.perform(get("/api/v1/support/tickets")
                        .with(jwt().jwt(j -> j.subject("cust-sub-2"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(post("/api/v1/support/tickets/" + ticketId + "/reply")
                        .with(jwt().jwt(j -> j.subject("cust-sub-1")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Please check urgently\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.length()").value(1));

        mockMvc.perform(post("/api/v1/support/tickets/" + ticketId + "/reply")
                        .with(jwt().jwt(j -> j.subject("cust-sub-2")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Unauthorized access\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/ops/api/v1/support/tickets")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_OPERATIONS"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].ticketId").value(ticketId));

        mockMvc.perform(post("/ops/api/v1/support/tickets/" + ticketId + "/reply")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_OPERATIONS")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"We verified your ledger entry.\",\"actor\":\"Support Lead\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.messages.length()").value(2));

        mockMvc.perform(patch("/ops/api/v1/support/tickets/" + ticketId + "/status")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_ADMIN")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"RESOLVED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"));
    }
}
