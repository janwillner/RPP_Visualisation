using System.Buffers.Binary;
using System.Text;
using System.Text.Json.Nodes;

namespace AdsBridge.Tests;

/// <summary>The bridge's EtherNet/IP driver (ADR 0025) through its requests, against a fake Logix controller.</summary>
public class EipBridgeTests
{
    private const ushort Array = 0x2000;
    private const int Capacity = 300;

    /// <summary>
    /// A controller with the manifest, a conveyor <c>Infeed1</c> carrying two products and a fault, and a program-scoped
    /// conveyor <c>Outfeed</c>; layouts as Logix lays them out: 8-byte members aligned, BOOLs in hidden SINTs.
    /// </summary>
    private static FakeController Controller()
    {
        var c = new FakeController();
        c.Template(0xF01, "VisuString80", 84, new FakeMember("LEN", 0xC4, 0, 0), new FakeMember("DATA", 0xC2 | Array, 80, 4));
        c.Template(0x101, "ST_VisuFault", 88, new FakeMember("ZZZZZZZZZZST_VisuFau0", 0xC2, 0, 0), new FakeMember("bActive", 0xC1, 0, 0), new FakeMember("sMessage", 0x8F01, 0, 4));
        c.Template(0x102, "ST_VisuProduct", 16,
            new FakeMember("nId", 0xC8, 0, 0), new FakeMember("ZZZZZZZZZZST_VisuPro1", 0xC2, 0, 4), new FakeMember("bValid", 0xC1, 0, 4), new FakeMember("fX", 0xCB, 0, 8));
        c.Template(0x103, "ST_VisuConveyorState", 4912,
            new FakeMember("nTimestamp", 0xC9, 0, 0), new FakeMember("fBeltPosition", 0xCB, 0, 8), new FakeMember("nProductCount", 0xC7, 0, 16),
            new FakeMember("aProducts", 0x8102 | Array, Capacity, 24), new FakeMember("stFault", 0x8101, 0, 24 + 16 * Capacity));
        c.Template(0x104, "ST_VisuConveyor", 4912, new FakeMember("stState", 0x8103, 0, 0));
        c.Template(0x105, "FB_VisuConveyor", 4996, new FakeMember("vo_Visu", 0x8104, 0, 0), new FakeMember("sPath", 0x8F01, 0, 4912));
        c.Template(0x106, "ST_VisuManifest", 8, new FakeMember("nProtocolVersion", 0xC7, 0, 0), new FakeMember("nConfigVersion", 0xC8, 0, 4));

        var manifest = new byte[8];
        BinaryPrimitives.WriteUInt16LittleEndian(manifest, 22);
        BinaryPrimitives.WriteUInt32LittleEndian(manifest.AsSpan(4), 3);
        c.Tag("", "GVL_Visu_stManifest", 0x8106, manifest);

        var infeed = new byte[4996];
        BinaryPrimitives.WriteUInt64LittleEndian(infeed, 1234567890123456789);
        BinaryPrimitives.WriteDoubleLittleEndian(infeed.AsSpan(8), 1250.5);
        Product(infeed, 0, 7, true, 1.5);
        Product(infeed, 1, 8, false, -2);
        SetCount(infeed, 2);
        int fault = 24 + 16 * Capacity;
        infeed[fault] = 0b1; // bActive
        Text(infeed, fault + 4, "Jam at infeed");
        Text(infeed, 4912, "Infeed1");
        c.Tag("", "Infeed1", 0x8105, infeed);
        c.Tag("Program:Line1", "Outfeed", 0x8105, new byte[4996]);
        return c;
    }

    private static void Product(byte[] image, int index, uint id, bool valid, double x)
    {
        var entry = image.AsSpan(24 + 16 * index);
        BinaryPrimitives.WriteUInt32LittleEndian(entry, id);
        entry[4] = (byte)(valid ? 1 : 0);
        BinaryPrimitives.WriteDoubleLittleEndian(entry[8..], x);
    }

    private static void SetCount(byte[] image, ushort count) => BinaryPrimitives.WriteUInt16LittleEndian(image.AsSpan(16), count);

    private static void Text(byte[] image, int offset, string text)
    {
        BinaryPrimitives.WriteInt32LittleEndian(image.AsSpan(offset), text.Length);
        Encoding.ASCII.GetBytes(text).CopyTo(image, offset + 4);
    }

    private sealed class ManualClock : TimeProvider
    {
        private DateTimeOffset _now = DateTimeOffset.UnixEpoch;

        public override DateTimeOffset GetUtcNow() => _now;

        public void Advance(TimeSpan by) => _now += by;
    }

    private static JsonNode? Request(EipBridge bridge, string json) => bridge.Handle(JsonNode.Parse(json)!.AsObject());

    private static void AssertJson(string expected, JsonNode? actual) =>
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), actual), $"expected {expected}\nbut got {actual?.ToJsonString()}");

    [Fact]
    public void Names_the_type_of_a_tag_or_member_and_finds_no_other()
    {
        using var bridge = new EipBridge(Controller());

        AssertJson("\"ST_VisuManifest\"", Request(bridge, """{"id":1,"op":"typeOf","path":"GVL_Visu_stManifest"}"""));
        AssertJson("\"ST_VisuConveyor\"", Request(bridge, """{"id":2,"op":"typeOf","path":"Infeed1.vo_Visu"}"""));
        AssertJson("\"ST_VisuConveyor\"", Request(bridge, """{"id":3,"op":"typeOf","path":"Program:Line1.Outfeed.vo_Visu"}"""));
        Assert.Null(Request(bridge, """{"id":4,"op":"typeOf","path":"Missing"}"""));
        Assert.Null(Request(bridge, """{"id":5,"op":"typeOf","path":"Infeed1.vo_Visu.stConfig"}"""));
        Assert.Null(Request(bridge, """{"id":6,"op":"typeOf","path":"GVL_Config.stManifest"}"""));
    }

    [Fact]
    public void Reads_a_structure_by_its_templates_bits_strings_and_64_bit_values_included()
    {
        using var bridge = new EipBridge(Controller());

        var state = Request(bridge, """{"id":1,"op":"read","path":"Infeed1.vo_Visu.stState"}""");

        AssertJson("""
            {"nTimestamp":"1234567890123456789","fBeltPosition":1250.5,"nProductCount":2,
             "aProducts":[{"nId":7,"bValid":true,"fX":1.5},{"nId":8,"bValid":false,"fX":-2}],
             "stFault":{"bActive":true,"sMessage":"Jam at infeed"}}
            """, state);
    }

    [Fact]
    public void Reads_members_of_tags_in_one_go()
    {
        using var bridge = new EipBridge(Controller());

        var values = Request(bridge, """{"id":1,"op":"sumRead","paths":["GVL_Visu_stManifest.nConfigVersion","Infeed1.sPath"]}""");

        AssertJson("""[3,"Infeed1"]""", values);
    }

    [Fact]
    public void Reads_a_register_only_as_far_as_its_count_in_blocks_and_again_when_the_count_outgrew_it()
    {
        var controller = Controller();
        using var bridge = new EipBridge(controller);
        const string state = """{"id":1,"op":"read","path":"Infeed1.vo_Visu.stState"}""";

        Request(bridge, state);
        Assert.Equal([64], controller.Reads.Where(r => r.Name.Contains("aProducts")).Select(r => r.Count));
        Assert.DoesNotContain(controller.Reads, r => r.Name == "Infeed1.vo_Visu.stState");

        for (int i = 2; i < 100; i++) Product(controller.Image("Infeed1"), i, (uint)(100 + i), true, i);
        SetCount(controller.Image("Infeed1"), 100);
        controller.Reads.Clear();
        var products = Request(bridge, state)!["aProducts"]!.AsArray();

        Assert.Equal(100, products.Count);
        Assert.Equal([64, 192], controller.Reads.Where(r => r.Name.Contains("aProducts")).Select(r => r.Count));
    }

    [Fact]
    public void Gives_a_register_as_changes_within_a_session()
    {
        var controller = Controller();
        using var bridge = new EipBridge(controller);
        const string state = """{"id":1,"op":"sumRead","paths":["Infeed1.vo_Visu.stState"],"changes":"logix#1"}""";

        AssertJson("""{"$ids":[7,8],"$changed":[{"nId":7,"bValid":true,"fX":1.5},{"nId":8,"bValid":false,"fX":-2}]}""",
            Request(bridge, state)![0]!["aProducts"]);
        Product(controller.Image("Infeed1"), 1, 8, true, 4);

        AssertJson("""{"$ids":[7,8],"$changed":[{"nId":8,"bValid":true,"fX":4}]}""", Request(bridge, state)![0]!["aProducts"]);
    }

    [Fact]
    public void Finds_a_tag_the_controller_got_after_the_first_look()
    {
        var controller = Controller();
        var clock = new ManualClock();
        using var bridge = new EipBridge(controller, clock);
        const string infeed2 = """{"id":1,"op":"typeOf","path":"Infeed2.vo_Visu"}""";
        Assert.Null(Request(bridge, infeed2));

        controller.Tag("", "Infeed2", 0x8105, new byte[4996]);
        // The listing just read still answers, as for the tags the gateway asks for at every discovery...
        Assert.Null(Request(bridge, infeed2));
        // ...until it is older than 10 s.
        clock.Advance(TimeSpan.FromSeconds(11));

        AssertJson("\"ST_VisuConveyor\"", Request(bridge, infeed2));
    }

    [Fact]
    public void Knows_no_tag_of_a_program_the_controller_does_not_have()
    {
        var controller = Controller();
        using var bridge = new EipBridge(controller);

        Assert.Null(Request(bridge, """{"id":1,"op":"typeOf","path":"Program:Line2.Outfeed.vo_Visu"}"""));
        Assert.DoesNotContain(controller.Reads, r => r.Name == "Program:Line2.@tags");
    }

    [Fact]
    public void Reads_a_path_named_twice_in_a_request_once()
    {
        var controller = Controller();
        using var bridge = new EipBridge(controller);

        var values = Request(bridge, """{"id":1,"op":"sumRead","paths":["GVL_Visu_stManifest.nConfigVersion","GVL_Visu_stManifest.nConfigVersion"]}""");

        AssertJson("[3,3]", values);
        Assert.Single(controller.Reads, r => r.Name == "GVL_Visu_stManifest.nConfigVersion");
    }

    [Fact]
    public void Refuses_to_write()
    {
        using var bridge = new EipBridge(Controller());

        var error = Assert.Throws<InvalidOperationException>(() =>
            Request(bridge, """{"id":1,"op":"sumWrite","writes":[{"path":"Infeed1.sPath","value":"x"}]}"""));
        Assert.Contains("read-only", error.Message);
    }
}
